// ponytail: kenari-only fetch. Low-level resource fetchers so the poller can
// refresh each tier on its own cadence and stay inside kenari's rate limits.
import type {
  CatalogData,
  CatalogFreeTier,
  CatalogModel,
  CatalogPricing,
  KenariBalance,
  KenariCoupon,
  KenariPlan,
  KenariView,
  QuotaWindow,
  ReasoningOption,
  UsageBlock,
  UsageModel,
  UsagePoint,
  UsageRange,
  WeeklyResetReason,
  WeeklyResetStatus,
} from "../types/snapshot.js";
import { REASONING_OPTIONS } from "../types/snapshot.js";
import { fetchWithAuth } from "./auth.js";
import { getPath, toNumber, toStringValue } from "./path.js";
import { type RequestPriority, scheduleRequest } from "./ratelimit.js";

const ORIGIN = "https://kenari.id";
const BASE = `${ORIGIN}/v1`;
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

export class KenariError extends Error {
  readonly status: number;
  readonly retryAfterMs: number | undefined;

  constructor(message: string, status: number, retryAfterMs?: number) {
    super(message);
    this.name = "KenariError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

type Attempt<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

interface LogRow {
  readonly at: number;
  readonly costRp: number;
  readonly catalogRp: number;
}

let modelNameCache: { readonly at: number; readonly names: Record<string, string> } | undefined;

async function attempt<T>(label: string, run: () => Promise<T>): Promise<Attempt<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (err) {
    return { ok: false, error: `${label}: ${err instanceof Error ? err.message : String(err)}` };
  }
}

function retryAfterFromHeader(headers: Headers): number | undefined {
  const raw = headers.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0) return undefined;
  return seconds * 1000;
}

async function readJson(res: Response): Promise<unknown> {
  if (!res.ok) {
    throw new KenariError(`HTTP ${res.status}`, res.status, retryAfterFromHeader(res.headers));
  }
  return res.json();
}

async function getJson(
  url: string,
  apiKey: string,
  signal?: AbortSignal,
  priority: RequestPriority = "high",
): Promise<unknown> {
  const res = await scheduleRequest(priority, () => fetchWithAuth(url, apiKey, { signal }), signal);
  return readJson(res);
}

async function getPublicJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const res = await scheduleRequest("low", () => fetch(url, { signal }), signal);
  return readJson(res);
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

const WEEKLY_RESET_REASONS: ReadonlyArray<WeeklyResetReason> = [
  "used",
  "week_unused",
  "month_exhausted",
  "not_eligible",
];

function readWeeklyReset(entry: unknown): WeeklyResetStatus | undefined {
  if (entry === null || entry === undefined || typeof entry !== "object") return undefined;
  const available = getPath(entry, "available");
  if (typeof available !== "boolean") return undefined;
  const reason = toStringValue(getPath(entry, "reason"));
  return {
    available,
    refillRp: toNumber(getPath(entry, "refill_rp")) ?? 0,
    ...(reason === undefined || (WEEKLY_RESET_REASONS as ReadonlyArray<string>).includes(reason)
      ? { reason: reason as WeeklyResetReason | undefined }
      : {}),
  };
}

function readPlan(body: unknown): KenariPlan | undefined {
  const raw = getPath(body, "plan");
  if (raw === null || typeof raw !== "object") return undefined;
  const month = readWindow(getPath(body, "plan.windows.month"));
  const weeklyReset = readWeeklyReset(getPath(body, "plan.weekly_reset"));
  return {
    name: toStringValue(getPath(body, "plan.name")),
    endsAt: toStringValue(getPath(body, "coupon.expires_at")) ?? month?.resetsAt,
    alertPct: toNumber(getPath(body, "alert_pct")),
    windows: {
      week: readWindow(getPath(body, "plan.windows.week")),
      month,
    },
    ...(weeklyReset ? { weeklyReset } : {}),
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

function startOfUtcDay(ms: number): number {
  return Math.floor(ms / DAY_MS) * DAY_MS;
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
        catalogRp: (toNumber(getPath(row, "catalog_micro_idr")) ?? 0) / MICRO,
      },
    ];
  });
}

interface DailyDatum {
  readonly point: UsagePoint;
  readonly startMs: number;
  readonly endMs: number;
}

function readDailyData(body: unknown, now: number): ReadonlyArray<DailyDatum> {
  return readDailySeries(body).flatMap((point) => {
    if (point.at === undefined) return [];
    const startMs = startOfUtcDay(point.at);
    const endMs = Math.min(startMs + DAY_MS - 1, now);
    return [{ point, startMs, endMs }];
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
      catalogRp: hits.reduce((sum, row) => sum + row.catalogRp, 0),
    };
  });
}

export function buildHourlySeries(
  rows: ReadonlyArray<LogRow>,
  now: number,
): { readonly "24h": ReadonlyArray<UsagePoint>; readonly today: ReadonlyArray<UsagePoint> } {
  const weekStart = Math.floor(now / HOUR_MS) * HOUR_MS - 23 * HOUR_MS;
  const dayStart = Math.floor(now / DAY_MS) * DAY_MS;
  return {
    "24h": hourBuckets(rows, weekStart, 24),
    today: hourBuckets(rows, dayStart, Math.floor((now - dayStart) / HOUR_MS) + 1),
  };
}

async function fetchLogRows(apiKey: string, signal?: AbortSignal): Promise<ReadonlyArray<LogRow>> {
  const rows: LogRow[] = [];
  for (let page = 0; page < LOG_MAX_PAGES; page += 1) {
    const body = await getJson(
      `${BASE}/usage/log?range=24h&limit=${LOG_PAGE_SIZE}&page=${page}`,
      apiKey,
      signal,
      "low",
    );
    const data = getPath(body, "data");
    if (!Array.isArray(data)) break;
    for (const row of data) {
      const at = toNumber(getPath(row, "created_at"));
      if (at === undefined) continue;
      rows.push({
        at: at * 1000,
        costRp: (toNumber(getPath(row, "cost_micro_idr")) ?? 0) / MICRO,
        catalogRp: (toNumber(getPath(row, "catalog_micro_idr")) ?? 0) / MICRO,
      });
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
  const body = await getJson(`${BASE}/usage/daily?range=${range}`, apiKey, signal, "low");
  // Only the 7d window gets per-day `usage` enrichment (7 extra calls). The 30d
  // window keeps the raw daily buckets to stay inside the 60 req/min budget;
  // the GUI marks its Cost mode as estimated when buckets carry no value.
  if (range !== "7d") return readDailySeries(body);
  const data = readDailyData(body, Date.now());
  if (data.length === 0) return [];
  return Promise.all(
    data.map(async ({ point, startMs, endMs }) => {
      let block: UsageBlock | undefined;
      try {
        block = await fetchUsageTotals(apiKey, startMs, endMs, signal);
      } catch (err) {
        if (signal?.aborted) throw err;
        block = undefined;
      }
      return { ...point, catalogRp: block?.catalogRp ?? 0 };
    }),
  );
}

async function fetchUsageTotals(
  apiKey: string,
  startMs: number,
  endMs: number,
  signal?: AbortSignal,
): Promise<UsageBlock | undefined> {
  const start = Math.floor(startMs / 1000);
  const end = Math.floor(endMs / 1000);
  const body = await getJson(`${BASE}/usage?start=${start}&end=${end}`, apiKey, signal, "low");
  return readUsage(body);
}

async function fetchModelNames(
  apiKey: string,
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  if (modelNameCache && Date.now() - modelNameCache.at < MODEL_CACHE_MS)
    return modelNameCache.names;
  const body = await getJson(`${BASE}/models`, apiKey, signal, "low");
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

// ── Individual resource fetchers (used by the tiered poller) ─────────────────

export async function fetchQuotaView(
  apiKey: string,
  signal?: AbortSignal,
): Promise<{ readonly plan?: KenariPlan; readonly coupon?: KenariCoupon }> {
  const body = await getJson(`${BASE}/account/quota`, apiKey, signal);
  return { plan: readPlan(body), coupon: readCoupon(body) };
}

export async function fetchBalanceView(
  apiKey: string,
  signal?: AbortSignal,
): Promise<KenariBalance | undefined> {
  const body = await getJson(`${BASE}/account/balance`, apiKey, signal);
  return readBalance(body);
}

export async function fetchUsageView(
  apiKey: string,
  range: UsageRange,
  signal?: AbortSignal,
): Promise<UsageBlock | undefined> {
  const body = await getJson(`${BASE}/usage?range=${range}`, apiKey, signal);
  return readUsage(body);
}

export async function fetchLogSeries(
  apiKey: string,
  signal?: AbortSignal,
): Promise<{
  readonly "24h": ReadonlyArray<UsagePoint>;
  readonly today: ReadonlyArray<UsagePoint>;
}> {
  const rows = await fetchLogRows(apiKey, signal);
  return buildHourlySeries(rows, Date.now());
}

// ── Catalog + public pricing ─────────────────────────────────────────────────

const CHAT_ENDPOINT = "chat";
const MICRO_PRICING_KEYS = {
  input: ["price_in_micro_idr_per_1m", "input_micro_idr_per_1m", "input"],
  output: ["price_out_micro_idr_per_1m", "output_micro_idr_per_1m", "output"],
  cacheRead: ["price_cached_micro_idr_per_1m", "cached_input_micro_idr_per_1m", "cache_read"],
  cacheWrite: ["price_cache_write_micro_idr_per_1m", "cache_write_micro_idr_per_1m", "cache_write"],
} as const;

function firstNumber(source: unknown, keys: ReadonlyArray<string>): number | undefined {
  for (const key of keys) {
    const value = toNumber(getPath(source, key));
    if (value !== undefined) return value;
  }
  return undefined;
}

function microToRp(value: number | undefined): number | undefined {
  return value === undefined ? undefined : value / MICRO;
}

function readPricing(source: unknown): CatalogPricing | undefined {
  if (source === null || typeof source !== "object") return undefined;
  const input = microToRp(firstNumber(source, MICRO_PRICING_KEYS.input));
  const output = microToRp(firstNumber(source, MICRO_PRICING_KEYS.output));
  if (input === undefined && output === undefined) return undefined;
  const cacheRead = microToRp(firstNumber(source, MICRO_PRICING_KEYS.cacheRead));
  const cacheWrite = microToRp(firstNumber(source, MICRO_PRICING_KEYS.cacheWrite));
  return {
    inputPerM: input ?? 0,
    outputPerM: output ?? 0,
    ...(cacheRead === undefined ? {} : { cacheReadPerM: cacheRead }),
    ...(cacheWrite === undefined ? {} : { cacheWritePerM: cacheWrite }),
  };
}

function readPercent(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  // A promo factor (0..1) means the share of the regular price still charged.
  if (value > 0 && value < 1) return Math.round((1 - value) * 100);
  return Math.round(value);
}

interface DiscountInfo {
  readonly original?: CatalogPricing;
  readonly discountPct?: number;
  readonly teaser?: string;
}

function readDiscount(row: unknown, pricingRow: unknown, current: CatalogPricing): DiscountInfo {
  const teaser =
    toStringValue(getPath(pricingRow, "promo_teaser")) ??
    toStringValue(getPath(row, "promo_teaser")) ??
    undefined;
  const promo = getPath(pricingRow, "promo") ?? getPath(row, "promo");
  const tiers = getPath(pricingRow, "price_tiers");
  const tierOriginal = Array.isArray(tiers)
    ? readPricing(getPath(tiers[0], "original"))
    : undefined;
  const promoOriginal =
    promo !== null && typeof promo === "object"
      ? readPricing(getPath(promo, "original"))
      : undefined;
  const original = tierOriginal ?? promoOriginal;
  let discountPct: number | undefined;
  if (promo !== null && typeof promo === "object") {
    const percent = firstNumber(promo, ["percent", "pct", "discount_pct", "discount_percent"]);
    const factor = firstNumber(promo, ["factor", "rate"]);
    discountPct = readPercent(percent) ?? readPercent(factor);
  }
  if (discountPct === undefined && original) {
    const base = original.inputPerM > 0 ? original.inputPerM : original.outputPerM;
    const discounted = original.inputPerM > 0 ? current.inputPerM : current.outputPerM;
    if (base > 0 && discounted < base) discountPct = Math.round((1 - discounted / base) * 100);
  }
  const hasPromo = promo !== null && typeof promo === "object";
  return {
    ...(original ? { original } : {}),
    ...(discountPct === undefined || discountPct <= 0 ? {} : { discountPct }),
    ...(teaser || hasPromo
      ? { teaser: teaser ?? (discountPct ? `-${discountPct}%` : "promo") }
      : {}),
  };
}

function readFreeTier(body: unknown): CatalogFreeTier | undefined {
  const freeTier = getPath(body, "free_tier");
  if (freeTier === null || typeof freeTier !== "object") return undefined;
  const rpm = toNumber(getPath(freeTier, "rpm"));
  const daily = toNumber(getPath(freeTier, "daily"));
  if (rpm === undefined || daily === undefined) return undefined;
  return { rpm, daily };
}

function isReasoningOption(value: unknown): value is ReasoningOption {
  return typeof value === "string" && REASONING_OPTIONS.some((option) => option === value);
}

/**
 * Combines the live model list (`/v1/models`) with the public pricing feed
 * (`/api/public/pricing`), which also carries `usd_idr_rate` and promo data.
 * Only chat models are kept: those are the models OpenCode calls.
 */
export function parseCatalog(modelsBody: unknown, pricingBody: unknown): CatalogData {
  const rows = getPath(modelsBody, "data");
  const pricingItems = getPath(pricingBody, "items");
  const pricingByModel = new Map<string, unknown>();
  if (Array.isArray(pricingItems)) {
    for (const item of pricingItems) {
      const model = toStringValue(getPath(item, "model"));
      if (model) pricingByModel.set(model, item);
    }
  }
  const models: CatalogModel[] = [];
  if (Array.isArray(rows)) {
    let rank = 0;
    for (const row of rows) {
      const endpoints = getPath(row, "endpoints");
      if (!Array.isArray(endpoints) || !endpoints.includes(CHAT_ENDPOINT)) continue;
      const id = toStringValue(getPath(row, "id"));
      if (!id) continue;
      rank += 1;
      const pricingRow = pricingByModel.get(id);
      const current = readPricing(pricingRow) ??
        readPricing(getPath(row, "pricing")) ?? {
          inputPerM: 0,
          outputPerM: 0,
        };
      const discount = readDiscount(row, pricingRow, current);
      const free =
        getPath(row, "pricing.free") === true ||
        (pricingRow !== undefined && getPath(pricingRow, "free") === true);
      const subscriberOnly =
        pricingRow !== undefined && getPath(pricingRow, "subscriber_only") === true;
      const modalities = getPath(row, "modalities");
      const inputModalities = getPath(modalities, "input");
      const outputModalities = getPath(modalities, "output");
      const contextLength = toNumber(getPath(row, "context_length"));
      const maxOutputTokens = toNumber(getPath(row, "max_output_tokens"));
      const reasoning = getPath(row, "reasoning") === true;
      const rawReasoningOptions = getPath(row, "reasoning_options");
      const reasoningOptions = Array.isArray(rawReasoningOptions)
        ? rawReasoningOptions.filter(isReasoningOption)
        : [];
      const marketInput = microToRp(firstNumber(pricingRow, ["market_in_micro_idr_per_1m"]));
      const marketOutput = microToRp(firstNumber(pricingRow, ["market_out_micro_idr_per_1m"]));
      const sunsetAt =
        toNumber(getPath(row, "sunset_at")) ?? toNumber(getPath(pricingRow, "sunset_at"));
      models.push({
        rank,
        id,
        name:
          toStringValue(getPath(pricingRow, "display_name")) ??
          toStringValue(getPath(row, "name")) ??
          id,
        provider: toStringValue(getPath(row, "owned_by")) ?? "kenari",
        free,
        subscriberOnly,
        included: free || subscriberOnly,
        ...(contextLength === undefined ? {} : { contextLength }),
        ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
        inputModalities: Array.isArray(inputModalities)
          ? inputModalities.filter((m): m is string => typeof m === "string")
          : [],
        outputModalities: Array.isArray(outputModalities)
          ? outputModalities.filter((m): m is string => typeof m === "string")
          : [],
        reasoning,
        reasoningOptions,
        toolCall: getPath(row, "tool_call") === true,
        pricing: current,
        ...(discount.original ? { originalPricing: discount.original } : {}),
        ...(discount.discountPct === undefined ? {} : { discountPct: discount.discountPct }),
        ...(discount.teaser ? { promoTeaser: discount.teaser } : {}),
        ...(marketInput === undefined ? {} : { marketInputPerM: marketInput }),
        ...(marketOutput === undefined ? {} : { marketOutputPerM: marketOutput }),
        ...(sunsetAt === undefined ? {} : { sunsetAt }),
      });
    }
  }
  const usdIdrRate = toNumber(getPath(pricingBody, "usd_idr_rate")) ?? 0;
  const freeTier = readFreeTier(pricingBody);
  return {
    models,
    usdIdrRate: Math.max(usdIdrRate, 0),
    ...(freeTier ? { freeTier } : {}),
  };
}

export async function fetchCatalog(signal?: AbortSignal): Promise<CatalogData> {
  const [modelsBody, pricingBody] = await Promise.all([
    getPublicJson(`${BASE}/models`, signal),
    getPublicJson(`${ORIGIN}/api/public/pricing`, signal),
  ]);
  return parseCatalog(modelsBody, pricingBody);
}

// ── One-shot composition (kept for tests and one-off snapshots) ──────────────

export async function fetchKenari(
  config: { readonly apiKey: string },
  signal?: AbortSignal,
): Promise<KenariView> {
  if (!config.apiKey) return { error: "kenari apiKey is empty (set KENARI_API_KEY)" };
  const apiKey = config.apiKey;
  const [quota, balance, daily7, daily30, log, models, ...usages] = await Promise.all([
    attempt("quota", () => getJson(`${BASE}/account/quota`, apiKey, signal)),
    attempt("balance", () => getJson(`${BASE}/account/balance`, apiKey, signal)),
    attempt("usage daily 7d", () => getJson(`${BASE}/usage/daily?range=7d`, apiKey, signal)),
    attempt("usage daily 30d", () => getJson(`${BASE}/usage/daily?range=30d`, apiKey, signal)),
    attempt("usage log", () => fetchLogRows(apiKey, signal)),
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
    const hourly = buildHourlySeries(log.value, now);
    series["24h"] = hourly["24h"];
    series.today = hourly.today;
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
