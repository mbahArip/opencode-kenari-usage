import type { Settings } from "../types/config.js";
import type { KenariPlan, QuotaWindow } from "../types/index.js";
import {
  fetchBalanceView,
  fetchCatalog,
  fetchDailySeries,
  fetchLogSeries,
  fetchQuotaView,
  fetchUsageView,
  KenariError,
} from "./kenari.js";
import type { KenariData } from "./payload.js";
import { type SessionLike, summarize } from "./usage.js";
import { type QuotaTone, quotaTone } from "./view.js";

const TICK_MS = 5_000;
const CHANGE_DEBOUNCE_MS = 200;
const MANUAL_REFRESH_MIN_MS = 3_000;
const LOCAL_TTL_MS = 30_000;
const LOG_TTL_MS = 300_000;
const DAILY_TTL_MS = 600_000;
const CATALOG_TTL_MS = 600_000;
const BACKOFF_BASE_MS = 5_000;
const BACKOFF_CAP_MS = 300_000;
const USAGE_RANGES = ["today", "24h", "7d", "30d"] as const;
const ALERT_THRESHOLDS = [80, 90, 100] as const;

export interface QuotaAlert {
  readonly window: "week" | "month";
  readonly pct: number;
  readonly tone: QuotaTone;
}

export interface PollerDeps {
  readonly getSettings: () => Settings;
  readonly onChanged: () => void;
  readonly onAlert: (alert: QuotaAlert) => void;
  readonly listSessions: () => Promise<Array<SessionLike>>;
  readonly now?: () => number;
  readonly jitter?: () => number;
}

export interface Poller {
  getData(): KenariData;
  refreshNow(): void;
  onSettingsChanged(): void;
  triggerLocal(): void;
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
  quota: "quota",
  balance: "balance",
  usage: "usage",
  log: "usage log",
  daily: "usage daily",
  catalog: "catalog",
  local: "local",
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
  const lastAlerted: Record<"week" | "month", number> = { week: 0, month: 0 };
  let data: KenariData = {
    usage: {},
    series: {},
    localUsage: summarize([]),
    errors: [],
    fetchedAt: 0,
    ready: false,
  };
  let stopped = false;
  let changedTimer: ReturnType<typeof setTimeout> | undefined;
  let authErrorLogged = false;
  let lastManualRefresh = 0;

  function markChanged(): void {
    if (changedTimer !== undefined) return;
    changedTimer = setTimeout(() => {
      changedTimer = undefined;
      if (!stopped) deps.onChanged();
    }, CHANGE_DEBOUNCE_MS);
  }

  function setError(key: string, message: string): void {
    if (errors.get(key) === message) return;
    errors.set(key, message);
  }

  function clearError(key: string): void {
    if (!errors.delete(key)) return;
  }

  function ttlFor(name: ResourceName, settings: Settings): number {
    const refreshMs = settings.refreshSeconds * 1000;
    switch (name) {
      case "quota":
        return refreshMs;
      case "balance":
        return Math.max(refreshMs * 2, 60_000);
      case "usage":
        return refreshMs;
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

  function checkAlerts(plan: KenariPlan | undefined, settings: Settings): void {
    for (const which of ["week", "month"] as const) {
      const window: QuotaWindow | undefined = plan?.windows[which];
      if (!window) {
        lastAlerted[which] = 0;
        continue;
      }
      const pct = Math.round(window.usedFrac * 100);
      const level = ALERT_THRESHOLDS.filter((threshold) => pct >= threshold).at(-1) ?? 0;
      if (level === 0) {
        lastAlerted[which] = 0;
        continue;
      }
      if (level <= lastAlerted[which]) continue;
      lastAlerted[which] = level;
      if (!settings.quotaAlerts) continue;
      deps.onAlert({ window: which, pct, tone: quotaTone(window.usedFrac) ?? "warning" });
    }
  }

  async function refreshQuota(key: string, signal: AbortSignal, settings: Settings): Promise<void> {
    const { plan, coupon } = await fetchQuotaView(key, signal);
    data = { ...data, plan, coupon, fetchedAt: now() };
    checkAlerts(plan, settings);
    clearError("quota");
  }

  async function refreshBalance(key: string, signal: AbortSignal): Promise<void> {
    const balance = await fetchBalanceView(key, signal);
    data = { ...data, balance, fetchedAt: now() };
    clearError("balance");
  }

  async function refreshUsage(key: string, signal: AbortSignal): Promise<void> {
    let retryAfterMs: number | undefined;
    await Promise.all(
      USAGE_RANGES.map(async (range) => {
        const errorKey = `usage ${range}`;
        try {
          const block = await fetchUsageView(key, range, signal);
          if (block) data = { ...data, usage: { ...data.usage, [range]: block }, fetchedAt: now() };
          clearError(errorKey);
        } catch (err) {
          setError(errorKey, `${errorKey}: ${err instanceof Error ? err.message : String(err)}`);
          if (err instanceof KenariError && err.retryAfterMs !== undefined) {
            retryAfterMs = Math.max(retryAfterMs ?? 0, err.retryAfterMs);
          }
        }
      }),
    );
    if (retryAfterMs !== undefined) {
      throw new KenariError("rate limited", 429, retryAfterMs);
    }
  }

  async function refreshLog(key: string, signal: AbortSignal): Promise<void> {
    const series = await fetchLogSeries(key, signal);
    data = {
      ...data,
      series: { ...data.series, "24h": series["24h"], today: series.today },
      fetchedAt: now(),
    };
    clearError("usage log");
  }

  async function refreshDaily(key: string, signal: AbortSignal): Promise<void> {
    const [week, month] = await Promise.all([
      fetchDailySeries(key, "7d", signal),
      fetchDailySeries(key, "30d", signal),
    ]);
    data = { ...data, series: { ...data.series, "7d": week, "30d": month }, fetchedAt: now() };
    clearError("usage daily");
  }

  async function refreshCatalog(signal: AbortSignal): Promise<void> {
    const catalog = await fetchCatalog(signal);
    data = { ...data, catalog, fetchedAt: now() };
    clearError("catalog");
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
    const controller = new AbortController();
    controllers.add(controller);
    const key = settings.apiKey;
    try {
      switch (name) {
        case "quota":
          await refreshQuota(key, controller.signal, settings);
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
      if (!(name === "usage" && err instanceof KenariError)) {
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

  return {
    getData(): KenariData {
      return { ...data, errors: [...errors.values()] };
    },
    refreshNow(): void {
      const current = now();
      if (current - lastManualRefresh < MANUAL_REFRESH_MIN_MS) return;
      lastManualRefresh = current;
      // Manual refresh only pulls the fast tier; log/daily/catalog stay on
      // their own cadence so repeated clicks cannot blow the rate budget.
      for (const name of ["quota", "balance", "usage", "local"] as const) {
        resources[name].nextAt = current;
      }
      tick();
    },
    onSettingsChanged(): void {
      const current = now();
      lastAlerted.week = 0;
      lastAlerted.month = 0;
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
    stop(): void {
      stopped = true;
      clearInterval(timer);
      clearTimeout(changedTimer);
      for (const controller of controllers) controller.abort();
      controllers.clear();
    },
  };
}
