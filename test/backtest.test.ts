import { describe, expect, test } from "bun:test";
import { backtestWindows, summarizeBacktest } from "../lib/backtest.js";

describe("backtestWindows", () => {
  const DAY = 86_400_000;
  const base = Date.parse("2026-11-01T00:00:00Z");
  const daily = (requests: ReadonlyArray<number>) =>
    requests.map((value, index) => ({
      label: "",
      at: base + index * DAY,
      requests: value,
      costRp: 0,
    }));

  test("constant activity hits the truth at every point", () => {
    const points = daily(Array.from({ length: 20 }, () => 10));
    const samples = backtestWindows(points, {
      windowDays: 7,
      recentLookback: 2,
      completeThrough: base + 20 * DAY,
    });
    expect(samples.length).toBeGreaterThan(0);
    for (const sample of samples) {
      expect(sample.actualPct).toBe(100);
      expect(sample.oldPct).toBe(100);
      expect(sample.newPct).toBe(100);
    }
  });

  test("recent activity reacts to a burst the window average smooths out", () => {
    const points = daily([1, 1, 20, 1, 1, 1, 1]);
    const samples = backtestWindows(points, {
      windowDays: 7,
      recentLookback: 4,
      evalFractions: [0.6],
      completeThrough: base + 7 * DAY,
    });
    expect(samples).toHaveLength(1);
    const sample = samples[0];
    // The burst is capped at 3x the median, so recent activity projects 115%,
    // the window average 155%, and the blend 132%.
    expect(sample?.oldPct).toBe(155);
    expect(sample?.newPct).toBe(132);
    expect(sample?.newLowPct).toBe(115);
    expect(sample?.newHighPct).toBe(155);
  });

  test("sweep knobs reach the replay math", () => {
    const points = daily([1, 1, 20, 1, 1, 1, 1]);
    const [sample] = backtestWindows(points, {
      windowDays: 7,
      recentLookback: 4,
      evalFractions: [0.6],
      completeThrough: base + 7 * DAY,
      capMultiple: Number.POSITIVE_INFINITY,
    });
    // Without the cap the 20-request day keeps its full weight: 176% blended.
    expect(sample?.newPct).toBe(176);
    expect(sample?.newHighPct).toBe(191);
  });

  test("drops the partial last day", () => {
    const points = daily([10, 10, 10, 10, 10, 10, 10]);
    const complete = backtestWindows(points, {
      windowDays: 7,
      recentLookback: 2,
      completeThrough: base + 7 * DAY,
    });
    const partial = backtestWindows(points, {
      windowDays: 7,
      recentLookback: 2,
      completeThrough: base + 7 * DAY - 1,
    });
    expect(complete.length).toBe(5);
    expect(partial).toHaveLength(0);
  });
});

describe("summarizeBacktest", () => {
  test("groups by elapsed quarter and scores error, bias, coverage", () => {
    const buckets = summarizeBacktest([
      {
        evalFrac: 0.2,
        usedFrac: 0.2,
        actualPct: 100,
        oldPct: 80,
        newPct: 90,
        newLowPct: 85,
        newHighPct: 95,
      },
      {
        evalFrac: 0.6,
        usedFrac: 0.5,
        actualPct: 100,
        oldPct: 140,
        newPct: 110,
        newLowPct: 100,
        newHighPct: 120,
      },
    ]);
    expect(buckets[0]?.count).toBe(1);
    expect(buckets[0]?.oldMaePp).toBe(20);
    expect(buckets[0]?.newMaePp).toBe(10);
    expect(buckets[0]?.rangeCoveragePct).toBe(0);
    expect(buckets[1]?.count).toBe(0);
    expect(buckets[2]?.count).toBe(1);
    expect(buckets[2]?.oldBiasPp).toBe(40);
    expect(buckets[2]?.newBiasPp).toBe(10);
    expect(buckets[2]?.rangeCoveragePct).toBe(100);
  });
});
