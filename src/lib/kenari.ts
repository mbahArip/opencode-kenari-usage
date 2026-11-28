// ponytail: kenari-only fetch. One poll cycle: quota + balance + four usage
// ranges + two daily series + one paginated log, in parallel. No retry/backoff:
// add when kenari starts rate-limiting.
import type { KenariConfig } from "../types/config.js";
import type {
  KenariBalance,
  KenariCoupon,
  KenariPlan,
  KenariView,
  QuotaWindow,
  UsageBlock,
  UsageModel,
  UsagePoint,
  UsageRange,
} from "../types/snapshot.js";
import { fetchWithAuth } from "./auth.js";
import { getPath, toNumber, toStringValue } from "./path.js";

const BASE = "https://kenari.id/v1";
const MICRO = 1_000_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const RANGES: ReadonlyArray<UsageRange> = ["today", "24h", "7d", "30d"];
const LOG_PAGE_SIZE = 200;
const LOG_MAX_PAGES = 10;
const MODEL_CACHE_MS = 3_600_000;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

type Attempt<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

interface LogRow {
  readonly at: number;
  readonly costRp: number;
}

let modelNameCache: { readonly at: number; readonly names: Record<string, string> } | undefined;

async function attempt<T>(label: string, run: () => Promise<T>): Promise<Attempt<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (err) {
    return { ok: false, error: `${label}: ${err instanceof Error ? err.message : String(err)}` };
  }
}

async function getJson(url: string, apiKey: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetchWithAuth(url, apiKey, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function readWindow(entry: unknown): QuotaWindow | undefined {
  const budget = toNumber(getPath(entry, "budget_rp"));
  const used = toNumber(getPath(entry, "used_rp"));
  if (budget === undefined && used === undefined) return undefined;
  const budgetRp = budget ?? 0;
  const usedRp = used ?? 0;
  const apiFrac = toNumber(getPath(entry, "used_frac"));
  const usedFrac = Math.min(1, Math.max(0, apiFrac ?? (budgetRp > 0 ? usedRp / budgetRp : 0)));
  return {
    budgetRp,
    usedRp,
    remainingRp: toNumber(getPath(entry, "remaining_rp")) ?? Math.max(0, budgetRp - usedRp),
    usedFrac,
    resetsAt: toStringValue(getPath(entry, "resets_at")),
  };
}

function readPlan(body: unknown): KenariPlan | undefined {
  const raw = getPath(body, "plan");
  if (raw === null || typeof raw !== "object") return undefined;
  const month = readWindow(getPath(body, "plan.windows.month"));
  return {
    name: toStringValue(getPath(body, "plan.name")),
    endsAt: toStringValue(getPath(body, "coupon.expires_at")) ?? month?.resetsAt,
    alertPct: toNumber(getPath(body, "alert_pct")),
    windows: {
      week: readWindow(getPath(body, "plan.windows.week")),
      month,
    },
  };
}

function readCoupon(body: unknown): KenariCoupon | undefined {
  const raw = getPath(body, "coupon");
  if (raw === null || typeof raw !== "object") return undefined;
  return {
    name: toStringValue(getPath(raw, "name")),
    expiresAt: toStringValue(getPath(raw, "expires_at")),
    remainingRp: toNumber(getPath(raw, "remaining_rp")),
  };
}

function readBalance(body: unknown): KenariBalance | undefined {
  const balance = toNumber(getPath(body, "balance_micro_idr"));
  const available = toNumber(getPath(body, "available_micro_idr"));
  const reserved = toNumber(getPath(body, "reserved_micro_idr"));
  if (balance === undefined && available === undefined && reserved === undefined) return undefined;
  return {
    balanceRp: (balance ?? (available ?? 0) + (reserved ?? 0)) / MICRO,
    availableRp: (available ?? 0) / MICRO,
    reservedRp: (reserved ?? 0) / MICRO,
  };
}

function readUsage(body: unknown): UsageBlock | undefined {
  const rows = getPath(body, "data");
  if (!Array.isArray(rows)) return undefined;
  const byModel = rows.reduce<Map<string, UsageModel>>((map, row) => {
    const model = toStringValue(getPath(row, "model"));
    if (!model) return map;
    const previous = map.get(model) ?? {
      model,
      requests: 0,
      input: 0,
      tokens: 0,
      cached: 0,
      costRp: 0,
      catalogRp: 0,
    };
    const prompt = toNumber(getPath(row, "prompt_tokens")) ?? 0;
    const completion = toNumber(getPath(row, "completion_tokens")) ?? 0;
    map.set(model, {
      model,
      requests: previous.requests + (toNumber(getPath(row, "requests")) ?? 0),
      input: previous.input + prompt,
      tokens: previous.tokens + prompt + completion,
      cached: previous.cached + (toNumber(getPath(row, "cached_prompt_tokens")) ?? 0),
      costRp: previous.costRp + (toNumber(getPath(row, "cost_micro_idr")) ?? 0) / MICRO,
      catalogRp: previous.catalogRp + (toNumber(getPath(row, "catalog_micro_idr")) ?? 0) / MICRO,
    });
    return map;
  }, new Map());
  const models = [...byModel.values()].sort((a, b) => b.tokens - a.tokens);
  return {
    requests: models.reduce((sum, entry) => sum + entry.requests, 0),
    input: models.reduce((sum, entry) => sum + entry.input, 0),
    tokens: models.reduce((sum, entry) => sum + entry.tokens, 0),
    cached: models.reduce((sum, entry) => sum + entry.cached, 0),
    costRp: models.reduce((sum, entry) => sum + entry.costRp, 0),
    catalogRp: models.reduce((sum, entry) => sum + entry.catalogRp, 0),
    byModel: models,
  };
}

function dayLabel(date: string): string {
  const month = MONTHS[Number(date.slice(5, 7)) - 1];
  const day = Number(date.slice(8, 10));
  if (!month || !Number.isFinite(day)) return date;
  return `${month} ${day}`;
}

function readDailySeries(body: unknown): ReadonlyArray<UsagePoint> {
  const rows = getPath(body, "data");
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const date = toStringValue(getPath(row, "date"));
    if (!date) return [];
    const timestamp = Date.parse(`${date}T00:00:00Z`);
    return [
      {
        label: dayLabel(date),
        at: Number.isFinite(timestamp) ? timestamp : undefined,
        requests: toNumber(getPath(row, "requests")) ?? 0,
        costRp: (toNumber(getPath(row, "cost_micro_idr")) ?? 0) / MICRO,
      },
    ];
  });
}

/** Hourly buckets, zero-filled, from startMs. The label is the UTC hour. */
function hourBuckets(
  rows: ReadonlyArray<LogRow>,
  startMs: number,
  count: number,
): ReadonlyArray<UsagePoint> {
  return Array.from({ length: count }, (_, index) => {
    const from = startMs + index * HOUR_MS;
    const to = from + HOUR_MS;
    const hits = rows.filter((row) => row.at >= from && row.at < to);
    const hour = new Date(from).getUTCHours();
    return {
      label: `${String(hour).padStart(2, "0")}:00`,
      at: from,
      requests: hits.length,
      costRp: hits.reduce((sum, row) => sum + row.costRp, 0),
    };
  });
}

async function fetchLog(apiKey: string, signal?: AbortSignal): Promise<ReadonlyArray<LogRow>> {
  const rows: LogRow[] = [];
  for (let page = 0; page < LOG_MAX_PAGES; page += 1) {
    const body = await getJson(
      `${BASE}/usage/log?range=24h&limit=${LOG_PAGE_SIZE}&page=${page}`,
      apiKey,
      signal,
    );
    const data = getPath(body, "data");
    if (!Array.isArray(data)) break;
    for (const row of data) {
      const at = toNumber(getPath(row, "created_at"));
      if (at === undefined) continue;
      rows.push({ at: at * 1000, costRp: (toNumber(getPath(row, "cost_micro_idr")) ?? 0) / MICRO });
    }
    if (getPath(body, "has_more") !== true || data.length < LOG_PAGE_SIZE) break;
  }
  return rows;
}

export async function fetchDailySeries(
  apiKey: string,
  range: "7d" | "30d",
  signal?: AbortSignal,
): Promise<ReadonlyArray<UsagePoint>> {
  const body = await getJson(`${BASE}/usage/daily?range=${range}`, apiKey, signal);
  return readDailySeries(body);
}

async function fetchModelNames(
  apiKey: string,
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  if (modelNameCache && Date.now() - modelNameCache.at < MODEL_CACHE_MS)
    return modelNameCache.names;
  const body = await getJson(`${BASE}/models`, apiKey, signal);
  const rows = getPath(body, "data");
  if (!Array.isArray(rows)) throw new Error("no data");
  const names = rows.reduce<Record<string, string>>((map, row) => {
    const id = toStringValue(getPath(row, "id"));
    if (id) map[id] = toStringValue(getPath(row, "name")) ?? id;
    return map;
  }, {});
  modelNameCache = { at: Date.now(), names };
  return names;
}

export async function fetchKenari(config: KenariConfig, signal?: AbortSignal): Promise<KenariView> {
  if (!config.apiKey) return { error: "kenari apiKey is empty (set KENARI_API_KEY)" };
  const apiKey = config.apiKey;
  const [quota, balance, daily7, daily30, log, models, ...usages] = await Promise.all([
    attempt("quota", () => getJson(`${BASE}/account/quota`, apiKey, signal)),
    attempt("balance", () => getJson(`${BASE}/account/balance`, apiKey, signal)),
    attempt("usage daily 7d", () => getJson(`${BASE}/usage/daily?range=7d`, apiKey, signal)),
    attempt("usage daily 30d", () => getJson(`${BASE}/usage/daily?range=30d`, apiKey, signal)),
    attempt("usage log", () => fetchLog(apiKey, signal)),
    attempt("models", () => fetchModelNames(apiKey, signal)),
    ...RANGES.map((range) =>
      attempt(`usage ${range}`, () => getJson(`${BASE}/usage?range=${range}`, apiKey, signal)),
    ),
  ]);

  const results = [quota, balance, daily7, daily30, log, models, ...usages];
  const errors = results.flatMap((result) => (result.ok ? [] : [result.error]));

  const usage: Partial<Record<UsageRange, UsageBlock>> = {};
  RANGES.forEach((range, index) => {
    const result = usages[index];
    if (!result?.ok) return;
    const block = readUsage(result.value);
    if (block) usage[range] = block;
  });

  const now = Date.now();
  const series: Partial<Record<UsageRange, ReadonlyArray<UsagePoint>>> = {};
  if (log.ok) {
    const weekStart = Math.floor(now / HOUR_MS) * HOUR_MS - 23 * HOUR_MS;
    const dayStart = Math.floor(now / DAY_MS) * DAY_MS;
    series["24h"] = hourBuckets(log.value, weekStart, 24);
    series.today = hourBuckets(log.value, dayStart, Math.floor((now - dayStart) / HOUR_MS) + 1);
  }
  if (daily7.ok) series["7d"] = readDailySeries(daily7.value);
  if (daily30.ok) series["30d"] = readDailySeries(daily30.value);

  return {
    plan: quota.ok ? readPlan(quota.value) : undefined,
    coupon: quota.ok ? readCoupon(quota.value) : undefined,
    balance: balance.ok ? readBalance(balance.value) : undefined,
    usage,
    series,
    modelNames: models.ok ? models.value : undefined,
    error: errors.length > 0 ? errors.join("; ") : undefined,
  };
}
