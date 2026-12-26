// ponytail: pure view helpers. No imports beyond types — dependency-free so the
// window bundle stays light and this file is safe to import from tests.
import type { QuotaWindow, UsagePoint } from "../types/snapshot.js";

const DAY_MS = 86_400_000;
const MONTH_MS = 30 * DAY_MS;

/** Below this fraction of the window, a projection swings too wildly to trust. */
export const MIN_ELAPSED_FRAC_WEEK = 0.05;
export const MIN_ELAPSED_FRAC_MONTH = 0.02;
/** Percentage-point band around the pace line that keeps the status from flickering. */
export const PACE_TOLERANCE_PCT = 2;
/** Data older than this is stale unless the caller tunes it to the refresh cadence. */
export const STALE_AFTER_MS = 15 * 60_000;
/** Each recent bucket is capped at this multiple of the median to blunt one burst. */
export const BURST_CAP_MULTIPLE = 3;
/** Fewer recent buckets than this cannot describe a rate. */
export const RECENT_MIN_BUCKETS = 3;
/** Each UTC weekday needs this many complete days before the profile is trusted. */
export const MIN_WEEKDAY_SAMPLES = 3;
/** The weekday correction is clamped so one lopsided stretch cannot explode the rate. */
export const WEEKDAY_SCALE_MIN = 0.5;
export const WEEKDAY_SCALE_MAX = 2;

/** Pill tone for a usage fraction, collapsed onto the host's three tones. */
export type QuotaTone = "success" | "warning" | "danger";

export function quotaTone(usedFrac: number | undefined): QuotaTone | undefined {
  if (usedFrac === undefined) return undefined;
  const frac = Math.min(1, Math.max(0, usedFrac));
  if (frac < 0.6) return "success";
  if (frac < 0.9) return "warning";
  return "danger";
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
  readonly dataAgeMs: number;
  /** True once the snapshot is older than `staleAfterMs`; shown alongside a status. */
  readonly stale: boolean;
  readonly safeDailyPct?: number;
  readonly currentDailyPct?: number;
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
  const dataAgeMs = Math.max(0, now - observedAt);
  const stale = dataAgeMs > staleAfterMs;
  const base = { usedPct, elapsedPct, dataAgeMs, stale };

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
  const statusFor = (pct: number): PaceDetail["status"] => {
    if (pct >= 100 + PACE_TOLERANCE_PCT) return "will-exceed";
    if (pct >= 100 - PACE_TOLERANCE_PCT) return "tight";
    return "on-track";
  };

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
  return projected;
}
