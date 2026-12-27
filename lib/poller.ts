import type { Settings } from "../types/config.js";
import type { CatalogData, UsageBlock, UsageRange } from "../types/snapshot.js";
import {
  fetchBalanceView,
  fetchCatalog,
  fetchDailySeries,
  fetchLogSeries,
  fetchQuotaView,
  fetchUsageView,
  KenariError,
} from "./kenari.js";
import type { ErrorEntry } from "./notifications.js";
import type { KenariData } from "./payload.js";
import type { SeriesData } from "./series-cache.js";
import { type SessionLike, summarize } from "./usage.js";

const TICK_MS = 5_000;
const CHANGE_DEBOUNCE_MS = 200;
const MANUAL_REFRESH_MIN_MS = 3_000;
const LOCAL_TTL_MS = 30_000;
const USAGE_TTL_MS = 900_000;
const LOG_TTL_MS = 900_000;
const DAILY_TTL_MS = 900_000;
const CATALOG_TTL_MS = 900_000;
const QUOTA_TRIGGER_DELAY_MS = 2_000;
const QUOTA_TRIGGER_MIN_MS = 10_000;
const BACKOFF_BASE_MS = 5_000;
const BACKOFF_CAP_MS = 300_000;
const USAGE_RANGES = ["today", "24h", "7d", "30d"] as const;

export interface PollerDeps {
  readonly getSettings: () => Settings;
  readonly onChanged: () => void;
  readonly onErrors?: (errors: ReadonlyArray<ErrorEntry>) => void;
  readonly listSessions: () => Promise<Array<SessionLike>>;
  readonly initialCatalog?: CatalogData;
  readonly onCatalog?: (catalog: CatalogData, at: number) => void;
  readonly initialSeries?: SeriesData;
  readonly initialSeriesFetchedAt?: number;
  readonly onSeries?: (series: SeriesData, at: number) => void;
  readonly now?: () => number;
  readonly jitter?: () => number;
}

export interface Poller {
  getData(): KenariData;
  refreshNow(): Promise<void>;
  onSettingsChanged(): void;
  triggerLocal(): void;
  triggerQuota(): void;
  stop(): void;
}

type ResourceName = "quota" | "balance" | "usage" | "log" | "daily" | "catalog" | "local";

interface ResourceState {
  nextAt: number;
  failures: number;
  inFlight: boolean;
}

const RESOURCE_NAMES: ReadonlyArray<ResourceName> = [
  "quota",
  "balance",
  "usage",
  "log",
  "daily",
  "catalog",
  "local",
];

const LABELS: Record<ResourceName, string> = {
  quota: "Quota",
  balance: "Balance",
  usage: "Usage",
  log: "Usage log",
  daily: "Usage daily",
  catalog: "Catalog",
  local: "Local",
};

const REQUIRES_KEY: Record<ResourceName, boolean> = {
  quota: true,
  balance: true,
  usage: true,
  log: true,
  daily: true,
  catalog: false,
  local: false,
};

export function createPoller(deps: PollerDeps): Poller {
  const now = deps.now ?? (() => Date.now());
  const jitter = deps.jitter ?? (() => Math.floor(Math.random() * 1_500));

  const resources: Record<ResourceName, ResourceState> = {
    quota: { nextAt: 0, failures: 0, inFlight: false },
    balance: { nextAt: 0, failures: 0, inFlight: false },
    usage: { nextAt: 0, failures: 0, inFlight: false },
    log: { nextAt: 0, failures: 0, inFlight: false },
    daily: { nextAt: 0, failures: 0, inFlight: false },
    catalog: { nextAt: 0, failures: 0, inFlight: false },
    local: { nextAt: 0, failures: 0, inFlight: false },
  };

  const errors = new Map<string, string>();
  const controllers = new Set<AbortController>();
  let data: KenariData = {
    usage: {},
    series: deps.initialSeries ?? {},
    localUsage: summarize([]),
    errors: [],
    fetchedAt: 0,
    quotaFetchedAt: 0,
    usageSyncedAt: 0,
    seriesFetchedAt: deps.initialSeriesFetchedAt ?? 0,
    ready: false,
    ...(deps.initialCatalog ? { catalog: deps.initialCatalog } : {}),
  };
  let stopped = false;
  let changedTimer: ReturnType<typeof setTimeout> | undefined;
  let quotaTriggerTimer: ReturnType<typeof setTimeout> | undefined;
  let lastQuotaStartedAt = 0;
  let authErrorLogged = false;
  let lastManualRefresh = 0;

  function markChanged(): void {
    if (changedTimer !== undefined) return;
    changedTimer = setTimeout(() => {
      changedTimer = undefined;
      if (!stopped) deps.onChanged();
    }, CHANGE_DEBOUNCE_MS);
  }

  function notifyErrors(): void {
    if (!deps.onErrors) return;
    const visible = new Map(errors);
    // The missing-key error stays an inline popover state, not a notice.
    visible.delete("auth");
    deps.onErrors([...visible.entries()]);
  }

  function setError(key: string, message: string): void {
    if (errors.get(key) === message) return;
    errors.set(key, message);
    notifyErrors();
  }

  function clearError(key: string): void {
    if (!errors.delete(key)) return;
    notifyErrors();
  }

  function ttlFor(name: ResourceName, settings: Settings): number {
    const refreshMs = settings.refreshSeconds * 1000;
    switch (name) {
      case "quota":
        return refreshMs;
      case "balance":
        return Math.max(refreshMs * 2, 60_000);
      case "usage":
        return USAGE_TTL_MS;
      case "log":
        return LOG_TTL_MS;
      case "daily":
        return DAILY_TTL_MS;
      case "catalog":
        return CATALOG_TTL_MS;
      case "local":
        return LOCAL_TTL_MS;
    }
  }

  async function refreshQuota(key: string, signal: AbortSignal): Promise<void> {
    const { plan, coupon } = await fetchQuotaView(key, signal);
    const at = now();
    data = { ...data, plan, coupon, fetchedAt: at, quotaFetchedAt: at };
    clearError("quota");
  }

  async function refreshBalance(key: string, signal: AbortSignal): Promise<void> {
    const balance = await fetchBalanceView(key, signal);
    data = { ...data, balance, fetchedAt: now() };
    clearError("balance");
  }

  async function refreshUsage(key: string, signal: AbortSignal): Promise<void> {
    let retryAfterMs: number | undefined;
    let rateLimited = false;
    const blocks: Partial<Record<UsageRange, UsageBlock>> = {};
    await Promise.all(
      USAGE_RANGES.map(async (range) => {
        const errorKey = `usage ${range}`;
        try {
          const block = await fetchUsageView(key, range, signal);
          if (block) blocks[range] = block;
          clearError(errorKey);
        } catch (err) {
          if (
            err instanceof KenariError &&
            (err.status === 429 || err.retryAfterMs !== undefined)
          ) {
            rateLimited = true;
            clearError(errorKey);
            if (err.retryAfterMs !== undefined) {
              retryAfterMs = Math.max(retryAfterMs ?? 0, err.retryAfterMs);
            }
          } else {
            setError(errorKey, `${errorKey}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }
      }),
    );
    if (Object.keys(blocks).length > 0 && !signal.aborted) {
      // The baseline is a fresh local summary captured with the sync so the
      // next delta starts from the same moment kenari's totals did.
      const sessions = await deps.listSessions();
      if (!signal.aborted) {
        const at = now();
        const local = summarize(sessions, at);
        data = {
          ...data,
          usage: { ...data.usage, ...blocks },
          localUsage: local,
          usageBaseline: local,
          usageSyncedAt: at,
          fetchedAt: at,
        };
      }
    }
    if (rateLimited) {
      throw new KenariError("rate limited", 429, retryAfterMs);
    }
  }

  async function refreshLog(key: string, signal: AbortSignal): Promise<void> {
    const series = await fetchLogSeries(key, signal);
    const fetchedAt = now();
    data = {
      ...data,
      series: { ...data.series, "24h": series["24h"], today: series.today },
      seriesFetchedAt: fetchedAt,
      fetchedAt,
    };
    clearError("usage log");
    deps.onSeries?.(data.series, fetchedAt);
  }

  async function refreshDaily(key: string, signal: AbortSignal): Promise<void> {
    const [week, month] = await Promise.all([
      fetchDailySeries(key, "7d", signal),
      fetchDailySeries(key, "30d", signal),
    ]);
    const fetchedAt = now();
    data = {
      ...data,
      series: { ...data.series, "7d": week, "30d": month },
      seriesFetchedAt: fetchedAt,
      fetchedAt,
    };
    clearError("usage daily");
    deps.onSeries?.(data.series, fetchedAt);
  }

  async function refreshCatalog(signal: AbortSignal): Promise<void> {
    const catalog = await fetchCatalog(signal);
    data = { ...data, catalog, fetchedAt: now() };
    clearError("catalog");
    deps.onCatalog?.(catalog, now());
  }

  async function refreshLocal(signal: AbortSignal): Promise<void> {
    if (signal.aborted) return;
    const sessions = await deps.listSessions();
    if (signal.aborted) return;
    data = { ...data, localUsage: summarize(sessions, now()) };
    clearError("local");
  }

  async function runResource(
    name: ResourceName,
    settings: Settings,
    startedAt: number,
  ): Promise<void> {
    const state = resources[name];
    state.inFlight = true;
    if (name === "quota") lastQuotaStartedAt = startedAt;
    const controller = new AbortController();
    controllers.add(controller);
    const key = settings.apiKey;
    try {
      switch (name) {
        case "quota":
          await refreshQuota(key, controller.signal);
          break;
        case "balance":
          await refreshBalance(key, controller.signal);
          break;
        case "usage":
          await refreshUsage(key, controller.signal);
          break;
        case "log":
          await refreshLog(key, controller.signal);
          break;
        case "daily":
          await refreshDaily(key, controller.signal);
          break;
        case "catalog":
          await refreshCatalog(controller.signal);
          break;
        case "local":
          await refreshLocal(controller.signal);
          break;
      }
      state.failures = 0;
      state.nextAt = now() + ttlFor(name, settings) + jitter();
    } catch (err) {
      // A 429 (or any server-requested Retry-After) is transient: keep the
      // retry schedule below but never raise a notice for it.
      if (!(err instanceof KenariError && (err.status === 429 || err.retryAfterMs !== undefined))) {
        const message = `${LABELS[name]}: ${err instanceof Error ? err.message : String(err)}`;
        setError(name, message);
      }
      const retryMs =
        err instanceof KenariError && err.retryAfterMs !== undefined
          ? err.retryAfterMs
          : Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** state.failures);
      state.failures += 1;
      state.nextAt = Math.max(startedAt, now()) + retryMs + jitter();
    } finally {
      state.inFlight = false;
      controllers.delete(controller);
      if (!data.ready) {
        data = { ...data, ready: true };
      }
      markChanged();
    }
  }

  function tick(): void {
    if (stopped) return;
    const settings = deps.getSettings();
    const current = now();
    if (!settings.apiKey) {
      if (!authErrorLogged) {
        setError("auth", "kenari api key is not set — add it in Settings");
        authErrorLogged = true;
      }
      if (!data.ready) {
        data = { ...data, ready: true };
        markChanged();
      }
    } else if (authErrorLogged) {
      clearError("auth");
      authErrorLogged = false;
    }
    for (const name of RESOURCE_NAMES) {
      const state = resources[name];
      if (state.inFlight) continue;
      if (current < state.nextAt) continue;
      if (REQUIRES_KEY[name] && !settings.apiKey) continue;
      void runResource(name, settings, current);
    }
  }

  const timer = setInterval(tick, TICK_MS);
  tick();

  function pumpQuotaTrigger(): void {
    quotaTriggerTimer = undefined;
    if (stopped) return;
    const current = now();
    const wait = QUOTA_TRIGGER_MIN_MS - (current - lastQuotaStartedAt);
    if (wait > 0) {
      quotaTriggerTimer = setTimeout(pumpQuotaTrigger, wait);
      return;
    }
    const settings = deps.getSettings();
    if (!settings.apiKey) return;
    const state = resources.quota;
    if (state.inFlight || state.failures > 0) return;
    void runResource("quota", settings, current);
  }

  return {
    getData(): KenariData {
      const visible = [...errors.entries()]
        .filter(([key]) => key !== "auth")
        .map(([, message]) => message);
      return { ...data, errors: visible };
    },
    async refreshNow(): Promise<void> {
      const current = now();
      if (current - lastManualRefresh < MANUAL_REFRESH_MIN_MS) return;
      lastManualRefresh = current;
      // Manual refresh forces quota/balance/usage/local immediately, even
      // between the 15-minute usage syncs; log/daily/catalog stay on their own
      // cadence so repeated clicks cannot blow the rate budget.
      const settings = deps.getSettings();
      const started = now();
      await Promise.allSettled(
        (["quota", "balance", "usage", "local"] as const).map((name) =>
          resources[name].inFlight ? Promise.resolve() : runResource(name, settings, started),
        ),
      );
    },
    onSettingsChanged(): void {
      const current = now();
      for (const name of RESOURCE_NAMES) {
        if (REQUIRES_KEY[name]) {
          resources[name].failures = 0;
          resources[name].nextAt = current;
        }
      }
      if (deps.getSettings().apiKey) {
        clearError("auth");
        authErrorLogged = false;
      }
      tick();
    },
    triggerLocal(): void {
      resources.local.nextAt = 0;
      tick();
    },
    triggerQuota(): void {
      if (stopped || quotaTriggerTimer !== undefined) return;
      quotaTriggerTimer = setTimeout(pumpQuotaTrigger, QUOTA_TRIGGER_DELAY_MS);
    },
    stop(): void {
      stopped = true;
      clearInterval(timer);
      clearTimeout(changedTimer);
      clearTimeout(quotaTriggerTimer);
      for (const controller of controllers) controller.abort();
      controllers.clear();
    },
  };
}
