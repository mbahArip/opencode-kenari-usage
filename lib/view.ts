// ponytail: pure view helpers. No imports beyond types — dependency-free so the
// window bundle stays light and this file is safe to import from tests.
import type { KenariView, QuotaWindow, UsagePoint, UsageSlice } from "../types/snapshot.js";

const DAY_MS = 86_400_000;
const MONTH_MS = 30 * DAY_MS;

/** Below this fraction of the window, a projection swings too wildly to trust. */
export const MIN_ELAPSED_FRAC_WEEK = 0.05;
export const MIN_ELAPSED_FRAC_MONTH = 0.02;
/** Percentage-point band around the pace line that keeps the status from flickering. */
export const PACE_TOLERANCE_PCT = 2;
/** Data older than this is stale unless the caller tunes it to the refresh cadence. */
export const STALE_AFTER_MS = 15 * 60_000;
/** Projected values above this are displayed as ">N%" instead of a number. */
export const PROJECTED_DISPLAY_CAP_PCT = 200;
/** Each recent bucket is capped at this multiple of the median to blunt one burst. */
export const BURST_CAP_MULTIPLE = 3;
/** Fewer recent buckets than this cannot describe a rate. */
export const RECENT_MIN_BUCKETS = 3;
/** Each UTC weekday needs this many complete days before the profile is trusted. */
export const MIN_WEEKDAY_SAMPLES = 3;
/** The weekday correction is clamped so one lopsided stretch cannot explode the rate. */
export const WEEKDAY_SCALE_MIN = 0.5;
export const WEEKDAY_SCALE_MAX = 2;

const RELATIVE_UNITS: Array<{ unit: Intl.RelativeTimeFormatUnit; ms: number }> = [
  { unit: "day", ms: DAY_MS },
  { unit: "hour", ms: 3_600_000 },
  { unit: "minute", ms: 60_000 },
];

export function resetRelative(
  resetAt: string | undefined,
  now = Date.now(),
  locale = "en",
): string | undefined {
  if (!resetAt) return undefined;
  const ms = Date.parse(resetAt) - now;
  if (!Number.isFinite(ms)) return undefined;
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (ms <= 0) {
    const ago = -ms;
    const unit = RELATIVE_UNITS.find(({ ms: size }) => ago >= size) ?? RELATIVE_UNITS[2];
    if (!unit) return undefined;
    return fmt.format(-Math.round(ago / unit.ms), unit.unit);
  }
  const unit = RELATIVE_UNITS.find(({ ms: size }) => ms >= size) ?? RELATIVE_UNITS[2];
  if (!unit) return undefined;
  return fmt.format(Math.round(ms / unit.ms), unit.unit);
}

function durationPart(value: number, unit: string): string {
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}

/**
 * Relative reset time, second precision: "2 hours 14 minutes", "15 minutes 30
 * seconds", "45 seconds". Minutes drop seconds once hours show, and hours drop
 * minutes once days show — a pill label cannot fit four units.
 */
export function formatResetDuration(
  resetAt: string | undefined,
  now = Date.now(),
): string | undefined {
  if (!resetAt) return undefined;
  const ms = Date.parse(resetAt) - now;
  if (!Number.isFinite(ms)) return undefined;
  if (ms <= 0) return "now";
  if (ms < 1000) return "now";
  let rest = Math.floor(ms / 1000);
  const days = Math.floor(rest / 86_400);
  rest -= days * 86_400;
  const hours = Math.floor(rest / 3_600);
  rest -= hours * 3_600;
  const minutes = Math.floor(rest / 60);
  const seconds = rest - minutes * 60;
  if (days > 0) {
    const day = durationPart(days, "day");
    return hours > 0 ? `${day} ${durationPart(hours, "hour")}` : day;
  }
  if (hours > 0) {
    const hour = durationPart(hours, "hour");
    return minutes > 0 ? `${hour} ${durationPart(minutes, "minute")}` : hour;
  }
  if (minutes > 0) {
    const minute = durationPart(minutes, "minute");
    return seconds > 0 ? `${minute} ${durationPart(seconds, "second")}` : minute;
  }
  return durationPart(seconds, "second");
}

const QUOTA_THRESHOLDS = [
  { below: 0.6, color: "#34d399" },
  { below: 0.75, color: "#facc15" },
  { below: 0.9, color: "#fb923c" },
] as const;

export function quotaColor(usedFrac: number | undefined): string | undefined {
  if (usedFrac === undefined) return undefined;
  const frac = Math.min(1, Math.max(0, usedFrac));
  return QUOTA_THRESHOLDS.find((tone) => frac < tone.below)?.color ?? "#f87171";
}

/** Icon key bucket for a usage fraction, 0..100 in 1% steps. */
export function chartBucket(usedFrac: number | undefined): number | undefined {
  if (usedFrac === undefined) return undefined;
  const pct = Math.min(100, Math.max(0, usedFrac * 100));
  return Math.round(pct);
}

/** Pill tone for a usage fraction, collapsed onto the host's three tones. */
export type QuotaTone = "success" | "warning" | "danger";

export function quotaTone(usedFrac: number | undefined): QuotaTone | undefined {
  if (usedFrac === undefined) return undefined;
  const frac = Math.min(1, Math.max(0, usedFrac));
  if (frac < 0.6) return "success";
  if (frac < 0.9) return "warning";
  return "danger";
}

/** True only when every kenari block failed, so the popover has nothing to show. */
export function kenariFailed(view: KenariView | undefined): boolean {
  if (!view?.error) return false;
  return !view.plan && !view.balance && Object.keys(view.usage ?? {}).length === 0;
}

export type PaceStatus =
  | "on-track"
  | "tight"
  | "will-exceed"
  | "limit-reached"
  | "insufficient-data"
  | "window-ended";

export interface PaceRange {
  readonly lowPct: number;
  readonly highPct: number;
}

/** Tail of the usage series used to estimate the current request activity. */
export interface PaceRecent {
  readonly points: ReadonlyArray<UsagePoint>;
  readonly bucketMs: number;
  /** Newest complete buckets inside the window to consider. */
  readonly lookback: number;
}

/** Request volume and the exact span it covers. */
export interface PaceBaseline {
  readonly requests: number;
  readonly periodMs: number;
}

export interface PaceDetail {
  readonly status: PaceStatus;
  readonly usedPct: number;
  /** Wall-clock progress, kept for the quota bar's "now" marker. */
  readonly elapsedPct: number;
  /** Blended end-of-window percentage, unclamped above 100; the UI caps display. */
  readonly projectedPct?: number;
  /** Projection spread between the window-average and recent rates. */
  readonly projectedRange?: PaceRange;
  /** Time until the budget is exhausted at the blended rate, from now. */
  readonly runOutIn?: string;
  /** How early the budget runs out relative to the window reset. */
  readonly runOutBeforeReset?: string;
  readonly resetsIn?: string;
  readonly dataAgeMs: number;
  /** True once the snapshot is older than `staleAfterMs`; shown alongside a status. */
  readonly stale: boolean;
  readonly safeDailyPct?: number;
  readonly currentDailyPct?: number;
  readonly runOutRange?: { earliestBeforeReset: string; latestBeforeReset?: string };
}

export interface PaceOptions {
  readonly now?: number;
  /**
   * When the usage snapshot was taken. The projection uses this clock so it
   * does not drift between data refreshes; the marker keeps the wall clock.
   */
  readonly observedAt?: number;
  readonly minElapsedFrac?: number;
  readonly staleAfterMs?: number;
  /**
   * Recent request buckets; combined with `baseline` to scale the window rate.
   * Omit to use the window average only.
   */
  readonly recent?: PaceRecent;
  /** Request volume over a known span, normally the matching usage range. */
  readonly baseline?: PaceBaseline;
  /** Daily buckets for the weekday/weekend pattern; weekly windows pass 30d. */
  readonly profile?: ReadonlyArray<UsagePoint>;
  /** Overrides `BURST_CAP_MULTIPLE`; the backtest harness sweeps it, `Infinity` disables it. */
  readonly capMultiple?: number;
  /** Exponent on the elapsed fraction for the recent weight; 1 is linear. */
  readonly blendExponent?: number;
}

/**
 * Mean request volume per UTC weekday, normalized to 1. Only complete days
 * count, and the result stays undefined until every weekday has
 * `MIN_WEEKDAY_SAMPLES` observations — a partial pattern is worse than none.
 * The API series is UTC-aligned, so the weekday here is the UTC weekday.
 */
export function weekdayProfile(
  points: ReadonlyArray<UsagePoint>,
  observedAt: number,
): ReadonlyArray<number> | undefined {
  const groups: Array<Array<number>> = Array.from({ length: 7 }, () => []);
  for (const point of points) {
    if (point.at === undefined || point.at + DAY_MS > observedAt) continue;
    groups[new Date(point.at).getUTCDay()]?.push(Math.max(0, point.requests));
  }
  if (groups.some((requests) => requests.length < MIN_WEEKDAY_SAMPLES)) return undefined;
  const means = groups.map(
    (requests) => requests.reduce((sum, count) => sum + count, 0) / requests.length,
  );
  const overall = means.reduce((sum, mean) => sum + mean, 0) / 7;
  if (overall <= 0) return undefined;
  return means.map((mean) => mean / overall);
}

/** Overlap-weighted mean weekday multiplier over [fromMs, toMs); 1 when unknown. */
function weekdayFactor(profile: ReadonlyArray<number>, fromMs: number, toMs: number): number {
  let weighted = 0;
  let total = 0;
  for (let dayStart = Math.floor(fromMs / DAY_MS) * DAY_MS; dayStart < toMs; dayStart += DAY_MS) {
    const overlap = Math.min(toMs, dayStart + DAY_MS) - Math.max(fromMs, dayStart);
    if (overlap <= 0) continue;
    weighted += overlap * (profile[new Date(dayStart).getUTCDay()] ?? 1);
    total += overlap;
  }
  return total > 0 ? weighted / total : 1;
}

/**
 * Request rate over the tail of the current window, in requests per ms. Only
 * complete buckets inside the window count, so a partial last bucket cannot
 * understate the rate and days before the window cannot inflate it. Each bucket
 * is capped at a multiple of the median so one burst cannot dominate.
 */
function recentRequestRate(
  points: ReadonlyArray<UsagePoint>,
  bucketMs: number,
  lookback: number,
  startMs: number,
  observedAt: number,
  capMultiple: number,
): number | undefined {
  if (bucketMs <= 0 || lookback <= 0) return undefined;
  const buckets: Array<{ at: number; requests: number }> = [];
  for (const point of points) {
    if (point.at === undefined) continue;
    if (point.at < startMs || point.at + bucketMs > observedAt) continue;
    buckets.push({ at: point.at, requests: Math.max(0, point.requests) });
  }
  if (buckets.length < RECENT_MIN_BUCKETS) return undefined;
  buckets.sort((a, b) => a.at - b.at);
  const recent = buckets.slice(-lookback);
  const requests = recent.map((bucket) => bucket.requests);
  const median = [...requests].sort((a, b) => a - b)[Math.floor(requests.length / 2)] ?? 0;
  const cap =
    median > 0 && Number.isFinite(capMultiple) ? median * capMultiple : Number.POSITIVE_INFINITY;
  const total = requests.reduce((sum, value) => sum + Math.min(value, cap), 0);
  return total / (recent.length * bucketMs);
}

/**
 * Sum of complete buckets and the exact span they cover, for use as the pace
 * baseline. The newest bucket is skipped while it is still filling, so the
 * count never covers more time than the span it is divided by.
 */
export function baselineFromSeries(
  points: ReadonlyArray<UsagePoint>,
  bucketMs: number,
  observedAt: number,
): PaceBaseline | undefined {
  if (bucketMs <= 0) return undefined;
  const complete = points.filter(
    (point) => point.at !== undefined && point.at + bucketMs <= observedAt,
  );
  if (complete.length === 0) return undefined;
  return {
    requests: complete.reduce((sum, point) => sum + Math.max(0, point.requests), 0),
    periodMs: complete.length * bucketMs,
  };
}

/**
 * Projects end-of-window usage from the budget fraction and elapsed time.
 *
 * One continuous formula covers both sides of the pace line: usage below the
 * linear rate projects under 100%, above it projects over 100% and also reports
 * when the budget runs out. Statuses form a tolerance band around 100% so the
 * message does not flicker, while the edge cases (too early, budget spent, reset
 * already passed) get their own neutral states instead of a percentage.
 *
 * When recent request buckets are supplied, their activity is compared with
 * `baseline` and used to scale the window's burn rate; the recent rate carries
 * more weight as the window matures. Every candidate rate is projected so the
 * caller can show a low-high range, and the status escalates from on-track to
 * tight when the high end of that range is close to the limit. A weekday profile
 * scales the recent rate by how much busier the remaining days are than the
 * stretch it was measured over. The result also reports the daily pace that
 * would land exactly on the budget, next to the current daily pace.
 */
export function paceDetail(
  window: QuotaWindow | undefined,
  periodMs: number,
  options: PaceOptions = {},
): PaceDetail | undefined {
  if (!window?.resetsAt || periodMs <= 0) return undefined;
  if (!Number.isFinite(window.usedFrac)) return undefined;
  const resetsAt = window.resetsAt;
  const resetMs = Date.parse(resetsAt);
  if (!Number.isFinite(resetMs)) return undefined;
  const usedFrac = Math.max(0, window.usedFrac);
  const now = options.now ?? Date.now();
  const observedAt = Math.min(options.observedAt ?? now, now);
  const staleAfterMs = options.staleAfterMs ?? STALE_AFTER_MS;
  const minElapsedFrac =
    options.minElapsedFrac ??
    (periodMs >= MONTH_MS ? MIN_ELAPSED_FRAC_MONTH : MIN_ELAPSED_FRAC_WEEK);
  const startMs = resetMs - periodMs;
  const elapsedFrac = Math.min(1, Math.max(0, (now - startMs) / periodMs));
  const observedFrac = Math.min(1, Math.max(0, (observedAt - startMs) / periodMs));
  const usedPct = Math.round(usedFrac * 100);
  const elapsedPct = Math.round(elapsedFrac * 100);
  const resetsIn = formatResetDuration(resetsAt, now);
  const dataAgeMs = Math.max(0, now - observedAt);
  const stale = dataAgeMs > staleAfterMs;
  const base = { usedPct, elapsedPct, resetsIn, dataAgeMs, stale };

  if (now >= resetMs) return { ...base, status: "window-ended" };
  if (usedFrac >= 1) return { ...base, status: "limit-reached" };
  if (observedFrac <= 0 || observedFrac < minElapsedFrac)
    return { ...base, status: "insufficient-data" };

  const observedElapsedMs = observedFrac * periodMs;
  const remainingMs = Math.max(0, resetMs - observedAt);
  const windowFracRate = usedFrac / observedElapsedMs;
  const baselineReqRate =
    options.baseline && options.baseline.periodMs > 0
      ? options.baseline.requests / options.baseline.periodMs
      : undefined;
  const recentReqRate = options.recent
    ? recentRequestRate(
        options.recent.points,
        options.recent.bucketMs,
        options.recent.lookback,
        startMs,
        observedAt,
        options.capMultiple ?? BURST_CAP_MULTIPLE,
      )
    : undefined;
  // Costs are flat on plan billing, so recent request activity scales the
  // window's measured burn rate instead of supplying currency directly.
  const recentFracRate =
    recentReqRate === undefined || baselineReqRate === undefined || baselineReqRate <= 0
      ? undefined
      : windowFracRate * (recentReqRate / baselineReqRate);
  const profile = options.profile ? weekdayProfile(options.profile, observedAt) : undefined;
  const recentCoverageMs = options.recent ? options.recent.lookback * options.recent.bucketMs : 0;
  // High-burn weekdays ahead of a quiet 24h estimate the rest of the window upward.
  // A zero denominator would turn the scale into NaN (0/0), so fall back to neutral.
  const measuredFactor =
    profile && recentCoverageMs > 0
      ? weekdayFactor(profile, observedAt - recentCoverageMs, observedAt)
      : 0;
  const weekdayScale =
    profile && recentFracRate !== undefined && measuredFactor > 0
      ? Math.min(
          WEEKDAY_SCALE_MAX,
          Math.max(WEEKDAY_SCALE_MIN, weekdayFactor(profile, observedAt, resetMs) / measuredFactor),
        )
      : 1;
  const adjustedRecentFracRate =
    recentFracRate === undefined ? undefined : recentFracRate * weekdayScale;
  // The window average dominates early; the recent rate takes over as it matures.
  const blendWeight = observedFrac ** (options.blendExponent ?? 1);
  const blendedFracRate =
    adjustedRecentFracRate === undefined
      ? windowFracRate
      : windowFracRate * (1 - blendWeight) + adjustedRecentFracRate * blendWeight;

  const pctAt = (rate: number) => Math.round((usedFrac + rate * remainingMs) * 100);
  const exhaustionAt = (rate: number) =>
    rate > 0 && usedFrac + rate * remainingMs > 1 ? observedAt + (1 - usedFrac) / rate : undefined;
  const beforeReset = (ms: number) => formatResetDuration(resetsAt, ms);
  const statusFor = (pct: number): PaceDetail["status"] =>
    pct >= 100 + PACE_TOLERANCE_PCT
      ? "will-exceed"
      : pct >= 100 - PACE_TOLERANCE_PCT
        ? "tight"
        : "on-track";

  const candidateRates = [
    windowFracRate,
    blendedFracRate,
    recentFracRate,
    adjustedRecentFracRate,
  ].filter((rate): rate is number => rate !== undefined);
  const minRate = Math.min(...candidateRates);
  const maxRate = Math.max(...candidateRates);

  const projectedPct = pctAt(blendedFracRate);
  const projectedRange =
    recentFracRate === undefined ? undefined : { lowPct: pctAt(minRate), highPct: pctAt(maxRate) };

  // Judge the blended projection, but never call it "on track" while the high
  // end of the range already sits inside the tight band.
  let status = statusFor(projectedPct);
  if (
    status === "on-track" &&
    projectedRange &&
    projectedRange.highPct >= 100 - PACE_TOLERANCE_PCT
  ) {
    status = "tight";
  }

  const projected: PaceDetail = {
    ...base,
    status,
    projectedPct,
    ...(projectedRange ? { projectedRange } : {}),
    // Daily pace that lands exactly on budget vs. the pace the projection assumes.
    safeDailyPct: Math.round(((1 - usedFrac) / (remainingMs / DAY_MS)) * 1_000_000) / 10_000,
    currentDailyPct: Math.round(blendedFracRate * DAY_MS * 1_000_000) / 10_000,
  };
  const exhaustionMs = exhaustionAt(blendedFracRate);
  if (exhaustionMs === undefined) return projected;

  // Earliest run-out comes from the fastest rate, latest from the slowest one.
  // The slowest rate may stay under budget, in which case there is no latest bound.
  const earliestMs = exhaustionAt(maxRate) ?? exhaustionMs;
  const latestMs = exhaustionAt(minRate);

  // Format first, then attach the range only if the earliest bound resolved.
  // A range without its earliest bound isn't meaningful, so it is dropped and
  // the UI falls back to the single runOutBeforeReset line.
  const earliestBeforeReset = beforeReset(earliestMs);
  const latestBeforeReset = latestMs === undefined ? undefined : beforeReset(latestMs);

  return {
    ...projected,
    runOutIn: formatResetDuration(new Date(exhaustionMs).toISOString(), now),
    runOutBeforeReset: beforeReset(exhaustionMs),
    ...(projectedRange && earliestBeforeReset !== undefined
      ? {
          runOutRange: {
            earliestBeforeReset,
            ...(latestBeforeReset !== undefined ? { latestBeforeReset } : {}),
          },
        }
      : {}),
  };
}

export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(Math.round(tokens));
}

export function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString("id-ID")}`;
}

export function splitModelKey(model: string): { provider: string; name: string } {
  const slash = model.indexOf("/");
  if (slash < 0) return { provider: "unknown", name: model };
  return { provider: model.slice(0, slash), name: model.slice(slash + 1) };
}

export function colorForModel(model: string, colors: Record<string, string>): string {
  let best: string | undefined;
  let bestLen = -1;
  for (const [prefix, color] of Object.entries(colors)) {
    if (model.startsWith(prefix) && prefix.length > bestLen) {
      best = color;
      bestLen = prefix.length;
    }
  }
  if (best) return best;
  let hash = 0;
  for (let i = 0; i < model.length; i++) hash = (hash * 31 + model.charCodeAt(i)) >>> 0;
  return `hsl(${hash % 360} 60% 65%)`;
}

export function colorForProvider(provider: string, colors: Record<string, string>): string {
  return colorForModel(`${provider}/`, colors);
}

export function providerDisplayName(providerID: string, names: Record<string, string>): string {
  if (names[providerID]) return names[providerID] as string;
  const needle = providerID.toLowerCase();
  for (const [id, name] of Object.entries(names)) {
    if (id.toLowerCase() === needle) return name;
  }
  return providerID;
}

export function sharePercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, (part / total) * 100));
}

export function sliceTotals(slice: UsageSlice): {
  cost: number;
  tokens: number;
  input: number;
  output: number;
  cache: number;
  cacheShare: number;
} {
  const base = slice.input + slice.output + slice.reasoning;
  return {
    cost: slice.cost,
    tokens: slice.tokens,
    input: slice.input,
    output: slice.output,
    cache: slice.cache,
    cacheShare: base > 0 ? Math.min(100, Math.max(0, (slice.cache / base) * 100)) : 0,
  };
}

export function updatedAgo(fetchedAt: number | undefined, now = Date.now()): string {
  if (!fetchedAt) return "";
  const ago = Math.max(0, now - fetchedAt);
  if (ago < 60_000) return "updated just now";
  const minutes = Math.floor(ago / 60_000);
  if (minutes < 60) return `updated ${minutes}m ago`;
  return `updated ${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
}
