// ponytail: offline replay of past windows for projection tuning. Pure — the
// caller supplies the daily series, so this never fetches and never ships in
// the GUI bundle. The series is measured in requests because the API reports
// zero cost on plan billing; requests are the populated signal, so the harness
// reuses the same activity-ratio mechanism as the live projection.

import type { UsagePoint } from "../types/snapshot.js";
import { paceDetail } from "./view.js";

const DAY_MS = 86_400_000;
const DEFAULT_EVAL_FRACTIONS = [0.1, 0.25, 0.5, 0.75, 0.9] as const;
const BUCKET_LABELS = ["0-25%", "25-50%", "50-75%", "75-100%"] as const;

export interface BacktestOptions {
  /**
   * Budget per window in requests. Omit to normalize against each window's real
   * volume, so every window ends at 100% and the projection is scored as a
   * forecast of the actual spend.
   */
  readonly budget?: number;
  readonly windowDays: number;
  /** Trailing buckets for the recent rate; production uses 24h / 7d. */
  readonly recentLookback: number;
  readonly evalFractions?: ReadonlyArray<number>;
  /** Drop the last partial day: pass Date.now(). */
  readonly completeThrough?: number;
  /** Per-bucket cap multiple for the recent rate; `Infinity` disables it. */
  readonly capMultiple?: number;
  /** Exponent on the elapsed fraction for the recent weight; 1 is linear. */
  readonly blendExponent?: number;
}

export interface BacktestSample {
  readonly evalFrac: number;
  readonly usedFrac: number;
  readonly actualPct: number;
  readonly oldPct?: number;
  readonly newPct?: number;
  readonly newLowPct?: number;
  readonly newHighPct?: number;
}

export interface BacktestBucket {
  readonly label: string;
  readonly count: number;
  readonly oldMaePp: number;
  readonly newMaePp: number;
  readonly oldBiasPp: number;
  readonly newBiasPp: number;
  readonly rangeCoveragePct: number;
}

/**
 * Slides a rolling window over complete daily buckets and projects at several
 * elapsed fractions. "Old" is the window-average math, "new" adds the trailing
 * activity ratio, and both are compared with the window's real final volume.
 */
export function backtestWindows(
  points: ReadonlyArray<UsagePoint>,
  options: BacktestOptions,
): ReadonlyArray<BacktestSample> {
  const { windowDays, recentLookback } = options;
  if (windowDays < 2 || recentLookback < 1) return [];
  const completeThrough = options.completeThrough ?? Number.POSITIVE_INFINITY;
  const days = points
    .flatMap((point) =>
      point.at === undefined ? [] : [{ at: point.at, requests: Math.max(0, point.requests) }],
    )
    .filter((day) => day.at + DAY_MS <= completeThrough)
    .sort((a, b) => a.at - b.at);
  if (days.length < windowDays) return [];
  const periodMs = windowDays * DAY_MS;
  const evalDays = Array.from(
    new Set(
      (options.evalFractions ?? DEFAULT_EVAL_FRACTIONS).map((fraction) =>
        Math.min(windowDays - 1, Math.max(1, Math.round(fraction * windowDays))),
      ),
    ),
  ).sort((a, b) => a - b);
  const samples: BacktestSample[] = [];

  for (let end = windowDays - 1; end < days.length; end++) {
    const window = days.slice(end - windowDays + 1, end + 1);
    const total = window.reduce((sum, day) => sum + day.requests, 0);
    const budget = options.budget ?? total;
    const last = window[window.length - 1];
    if (!last || budget <= 0) continue;
    const periodPoints: ReadonlyArray<UsagePoint> = window.map((day) => ({
      label: "",
      at: day.at,
      requests: day.requests,
      costRp: 0,
    }));
    const resetsAt = new Date(last.at + DAY_MS).toISOString();
    const actualPct = (total / budget) * 100;

    for (const evalDay of evalDays) {
      const prefix = window.slice(0, evalDay);
      const observed = prefix[prefix.length - 1];
      if (!observed) continue;
      const used = prefix.reduce((sum, day) => sum + day.requests, 0);
      const usedFrac = used / budget;
      if (usedFrac >= 1) continue;
      const now = observed.at + DAY_MS;
      const quota = {
        budgetRp: budget,
        usedRp: used,
        remainingRp: Math.max(0, budget - used),
        usedFrac,
        resetsAt,
      };
      const oldDetail = paceDetail(quota, periodMs, { now, observedAt: now });
      const newDetail = paceDetail(quota, periodMs, {
        now,
        observedAt: now,
        recent: {
          points: periodPoints.slice(0, evalDay),
          bucketMs: DAY_MS,
          lookback: recentLookback,
        },
        baseline: { requests: total, periodMs },
        capMultiple: options.capMultiple,
        blendExponent: options.blendExponent,
      });
      samples.push({
        evalFrac: evalDay / windowDays,
        usedFrac,
        actualPct,
        oldPct: oldDetail?.projectedPct,
        newPct: newDetail?.projectedPct,
        newLowPct: newDetail?.projectedRange?.lowPct,
        newHighPct: newDetail?.projectedRange?.highPct,
      });
    }
  }
  return samples;
}

/** Mean absolute error and bias per elapsed quarter, plus range coverage. */
export function summarizeBacktest(
  samples: ReadonlyArray<BacktestSample>,
): ReadonlyArray<BacktestBucket> {
  const mean = (values: ReadonlyArray<number>) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;

  return BUCKET_LABELS.map((label, index) => {
    const rows = samples.flatMap((sample) => {
      if (Math.min(3, Math.floor(sample.evalFrac * 4)) !== index) return [];
      if (sample.oldPct === undefined || sample.newPct === undefined) return [];
      return [
        {
          actual: sample.actualPct,
          old: sample.oldPct,
          next: sample.newPct,
          low: sample.newLowPct,
          high: sample.newHighPct,
        },
      ];
    });
    if (rows.length === 0) {
      return {
        label,
        count: 0,
        oldMaePp: 0,
        newMaePp: 0,
        oldBiasPp: 0,
        newBiasPp: 0,
        rangeCoveragePct: 0,
      };
    }
    const coverage = rows.flatMap((row) =>
      row.low === undefined || row.high === undefined
        ? []
        : [row.actual >= row.low && row.actual <= row.high ? 1 : 0],
    );
    return {
      label,
      count: rows.length,
      oldMaePp: mean(rows.map((row) => Math.abs(row.old - row.actual))),
      newMaePp: mean(rows.map((row) => Math.abs(row.next - row.actual))),
      oldBiasPp: mean(rows.map((row) => row.old - row.actual)),
      newBiasPp: mean(rows.map((row) => row.next - row.actual)),
      rangeCoveragePct: coverage.length > 0 ? mean(coverage) * 100 : 0,
    };
  });
}
