// Dev-only backtest CLI: bun scripts/backtest.ts
// Reads the live 30d daily series and scores the old window-average projection
// against the recent-rate projection. The API caps daily history at 30d.

import type { BacktestSample } from "../src/lib/backtest.js";
import { backtestWindows, summarizeBacktest } from "../src/lib/backtest.js";
import { fetchDailySeries } from "../src/lib/kenari.js";

const apiKey = Bun.env.KENARI_API_KEY;
if (!apiKey) throw new Error("Set KENARI_API_KEY to backtest against live daily usage.");

const points = await fetchDailySeries(apiKey, "30d");
const completeThrough = Date.now();
const presets = [
  { label: "weekly (7d, 3d recent)", windowDays: 7, recentLookback: 3 },
  { label: "monthly (30d, 7d recent)", windowDays: 30, recentLookback: 7 },
] as const;
const SWEEP_CAPS = [Number.POSITIVE_INFINITY, 2, 3, 5] as const;
const SWEEP_EXPONENTS = [1, 0.5, 2] as const;
const label = (cap: number, exponent: number) =>
  `cap ${Number.isFinite(cap) ? `${cap}x` : "off"}, blend ${exponent === 1 ? "linear" : `^${exponent}`}`;

const mean = (values: ReadonlyArray<number>) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const score = (samples: ReadonlyArray<BacktestSample>) => {
  const rows = samples.flatMap((sample) =>
    sample.oldPct === undefined || sample.newPct === undefined
      ? []
      : [{ actual: sample.actualPct, old: sample.oldPct, next: sample.newPct }],
  );
  if (rows.length === 0) return undefined;
  return {
    oldMae: mean(rows.map((row) => Math.abs(row.old - row.actual))),
    newMae: mean(rows.map((row) => Math.abs(row.next - row.actual))),
    oldBias: mean(rows.map((row) => row.old - row.actual)),
    newBias: mean(rows.map((row) => row.next - row.actual)),
  };
};

const printBuckets = (samples: ReadonlyArray<BacktestSample>) => {
  for (const bucket of summarizeBacktest(samples)) {
    if (bucket.count === 0) continue;
    console.log(
      `  ${bucket.label.padEnd(8)} n=${String(bucket.count).padStart(3)} | ` +
        `old MAE ${bucket.oldMaePp.toFixed(1)} pp, bias ${bucket.oldBiasPp.toFixed(1)} | ` +
        `new MAE ${bucket.newMaePp.toFixed(1)} pp, bias ${bucket.newBiasPp.toFixed(1)} | ` +
        `range covers ${bucket.rangeCoveragePct.toFixed(0)}%`,
    );
  }
};

console.log(
  `daily buckets: ${points.length}, complete through ${new Date(completeThrough).toISOString()}`,
);

for (const preset of presets) {
  const baseOptions = {
    windowDays: preset.windowDays,
    recentLookback: preset.recentLookback,
    completeThrough,
  };
  const samples = backtestWindows(points, baseOptions);
  console.log(`\n${preset.label}: ${samples.length} samples`);
  if (samples.length === 0) {
    console.log("  not enough complete history");
    continue;
  }
  printBuckets(samples);

  console.log("  sweep (all samples):");
  const baseline = score(samples);
  if (baseline) {
    console.log(
      `    window average        | MAE ${baseline.oldMae.toFixed(1).padStart(5)} | bias ${baseline.oldBias.toFixed(1).padStart(6)}`,
    );
  }
  let best: { cap: number; exponent: number; mae: number; bias: number } | undefined;
  for (const exponent of SWEEP_EXPONENTS) {
    for (const cap of SWEEP_CAPS) {
      const result = score(
        backtestWindows(points, {
          ...baseOptions,
          capMultiple: cap,
          blendExponent: exponent,
        }),
      );
      if (!result) continue;
      console.log(
        `    ${label(cap, exponent).padEnd(21)} | MAE ${result.newMae.toFixed(1).padStart(5)} | ` +
          `bias ${result.newBias.toFixed(1).padStart(6)}${cap === 3 && exponent === 1 ? "  <- production" : ""}`,
      );
      if (!best || result.newMae < best.mae) {
        best = { cap, exponent, mae: result.newMae, bias: result.newBias };
      }
    }
  }
  if (best) {
    const losesToAverage = baseline !== undefined && baseline.oldMae <= best.mae;
    console.log(
      `  best recent config: ${label(best.cap, best.exponent)} -> MAE ${best.mae.toFixed(1)} pp, bias ${best.bias.toFixed(1)}` +
        `${losesToAverage ? " (window average still wins on MAE)" : ""}`,
    );
    printBuckets(
      backtestWindows(points, {
        ...baseOptions,
        capMultiple: best.cap,
        blendExponent: best.exponent,
      }),
    );
  }
}
