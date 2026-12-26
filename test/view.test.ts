import { describe, expect, test } from "bun:test";
import { baselineFromSeries, paceDetail, quotaTone, weekdayProfile } from "../lib/view.js";

describe("quotaTone", () => {
  test("three tones at the pill thresholds", () => {
    expect(quotaTone(undefined)).toBeUndefined();
    expect(quotaTone(0.59)).toBe("success");
    expect(quotaTone(0.6)).toBe("warning");
    expect(quotaTone(0.89)).toBe("warning");
    expect(quotaTone(0.9)).toBe("danger");
    expect(quotaTone(1.4)).toBe("danger");
  });
});

describe("paceDetail", () => {
  const now = Date.parse("2026-11-24T00:00:00Z");
  const DAY = 86_400_000;
  const WEEK = 7 * DAY;
  const MONTH = 30 * DAY;
  const week = { resetsAt: "2026-11-27T12:00:00Z" };
  const make = (usedFrac: number) => ({
    budgetRp: 100,
    usedRp: usedFrac * 100,
    remainingRp: 100 - usedFrac * 100,
    usedFrac,
    ...week,
  });
  /** Window whose elapsed fraction is exactly `elapsedFrac`. */
  const atElapsed = (elapsedFrac: number, periodMs: number) => ({
    resetsAt: new Date(now + periodMs * (1 - elapsedFrac)).toISOString(),
  });

  test("projects continuously below the pace line", () => {
    const detail = paceDetail(make(0.2), WEEK, { now });
    expect(detail?.status).toBe("on-track");
    expect(detail?.usedPct).toBe(20);
    expect(detail?.elapsedPct).toBe(50);
    expect(detail?.projectedPct).toBe(40);
    expect(paceDetail(make(0), WEEK, { now })?.projectedPct).toBe(0);
    expect(paceDetail(make(0), WEEK, { now })?.status).toBe("on-track");
  });

  test("keeps the percentage above the pace line", () => {
    const detail = paceDetail(make(0.8), WEEK, { now });
    expect(detail?.status).toBe("will-exceed");
    expect(detail?.projectedPct).toBe(160);
  });

  test("projection counts from the observation, not from now", () => {
    const start = Date.parse(week.resetsAt) - WEEK;
    const observedAt = start + 3 * DAY;
    const detail = paceDetail(make(0.8), WEEK, { now, observedAt, staleAfterMs: 2 * DAY });
    // 0.8 of budget spent 3 days into the week: exhausted 3.75 days in.
    expect(detail?.projectedPct).toBe(187);
  });

  test("tolerance band around the pace line", () => {
    // 50% elapsed: 0.49 -> 98% (tight), 0.53 -> 106% (will-exceed).
    expect(paceDetail(make(0.49), WEEK, { now })?.projectedPct).toBe(98);
    expect(paceDetail(make(0.49), WEEK, { now })?.status).toBe("tight");
    expect(paceDetail(make(0.53), WEEK, { now })?.projectedPct).toBe(106);
    expect(paceDetail(make(0.53), WEEK, { now })?.status).toBe("will-exceed");
    expect(paceDetail(make(0.5), WEEK, { now })?.status).toBe("tight");
  });

  test("caps nothing in the return value", () => {
    const detail = paceDetail({ ...make(0.07), ...atElapsed(0.03, MONTH) }, MONTH, { now });
    expect(detail?.projectedPct).toBe(233);
    expect(detail?.status).toBe("will-exceed");
  });

  test("insufficient data early in the window", () => {
    const earlyWeek = paceDetail({ ...make(0.01), ...atElapsed(0.03, WEEK) }, WEEK, { now });
    expect(earlyWeek?.status).toBe("insufficient-data");
    expect(earlyWeek?.projectedPct).toBeUndefined();

    // The monthly floor is lower, so the same 3% elapsed projects.
    const earlyMonth = paceDetail({ ...make(0.01), ...atElapsed(0.03, MONTH) }, MONTH, { now });
    expect(earlyMonth?.status).not.toBe("insufficient-data");
    expect(earlyMonth?.projectedPct).toBe(33);
  });

  describe("recent rate", () => {
    const HOUR = 3_600_000;
    const baseline = { requests: 168, periodMs: WEEK }; // one request per hour
    /** Complete hourly buckets with the given request counts, ending at `lastAt`. */
    const hourly = (requests: ReadonlyArray<number>, lastAt: number) =>
      requests.map((value, index) => ({
        label: "",
        at: lastAt - (requests.length - 1 - index) * HOUR,
        requests: value,
        costRp: 0,
      }));

    test("matches the window math when the recent activity matches the baseline", () => {
      // 20% used halfway through the week; one request per hour matches an even burn.
      const points = hourly(
        Array.from({ length: 24 }, () => 1),
        now - HOUR,
      );
      const detail = paceDetail(make(0.2), WEEK, {
        now,
        recent: { points, bucketMs: HOUR, lookback: 24 },
        baseline,
      });
      expect(detail?.projectedPct).toBe(40);
      expect(detail?.projectedRange).toEqual({ lowPct: 40, highPct: 40 });
    });

    test("pulls the projection as the window matures", () => {
      const points = hourly(
        Array.from({ length: 24 }, () => 2),
        now - HOUR,
      );
      const detail = paceDetail(make(0.2), WEEK, {
        now,
        recent: { points, bucketMs: HOUR, lookback: 24 },
        baseline,
      });
      // Double the baseline activity: recent projects 60%, the window average 40%.
      expect(detail?.projectedPct).toBe(50);
      expect(detail?.projectedRange?.lowPct).toBe(40);
      expect(detail?.projectedRange?.highPct).toBe(60);
    });

    test("caps a single burst at three times the median bucket", () => {
      const requests = Array.from({ length: 24 }, () => 1);
      requests[5] = 1_000;
      const detail = paceDetail(make(0.2), WEEK, {
        now,
        recent: { points: hourly(requests, now - HOUR), bucketMs: HOUR, lookback: 24 },
        baseline,
      });
      // Capped to 26 requests over 24h: recent projects 42%, the window 40%.
      expect(detail?.projectedRange?.lowPct).toBe(40);
      expect(detail?.projectedRange?.highPct).toBe(42);
      expect(detail?.projectedPct).toBe(41);
    });

    test("capMultiple overrides the burst clip", () => {
      const requests = Array.from({ length: 24 }, () => 1);
      requests[5] = 1_000;
      const recent = { points: hourly(requests, now - HOUR), bucketMs: HOUR, lookback: 24 };
      const tight = paceDetail(make(0.2), WEEK, { now, recent, baseline, capMultiple: 2 });
      // 25 requests over 24h: the recent rate projects 41%.
      expect(tight?.projectedRange?.highPct).toBe(41);
      const loose = paceDetail(make(0.2), WEEK, {
        now,
        recent,
        baseline,
        capMultiple: Number.POSITIVE_INFINITY,
      });
      // No cap: the burst projects 873% and the blend 456%.
      expect(loose?.projectedRange?.highPct).toBe(873);
      expect(loose?.projectedPct).toBe(456);
    });

    test("blendExponent shifts how early the recent rate takes over", () => {
      const points = hourly(
        Array.from({ length: 24 }, () => 2),
        now - HOUR,
      );
      const options = {
        now,
        recent: { points, bucketMs: HOUR, lookback: 24 },
        baseline,
      };
      // Halfway through: linear weight 0.5 -> 50%, squared weight 0.25 -> 45%.
      expect(paceDetail(make(0.2), WEEK, options)?.projectedPct).toBe(50);
      expect(paceDetail(make(0.2), WEEK, { ...options, blendExponent: 2 })?.projectedPct).toBe(45);
      expect(paceDetail(make(0.2), WEEK, { ...options, blendExponent: 0.5 })?.projectedPct).toBe(
        54,
      );
    });

    test("ignores the partial newest bucket", () => {
      const complete = hourly(
        Array.from({ length: 23 }, () => 1),
        now - HOUR,
      );
      const partial = { label: "", at: now - 30 * 60_000, requests: 1_000, costRp: 0 };
      const detail = paceDetail(make(0.2), WEEK, {
        now,
        recent: { points: [...complete, partial], bucketMs: HOUR, lookback: 24 },
        baseline,
      });
      expect(detail?.projectedPct).toBe(40);
      expect(detail?.projectedRange).toEqual({ lowPct: 40, highPct: 40 });
    });

    test("ignores buckets before the window start", () => {
      const start = Date.parse(week.resetsAt) - WEEK;
      const observed = start + 10 * HOUR;
      const before = hourly(
        Array.from({ length: 14 }, () => 100),
        start - HOUR,
      );
      const inside = hourly(
        Array.from({ length: 10 }, () => 1),
        observed - HOUR,
      );
      const detail = paceDetail(
        {
          budgetRp: 100,
          usedRp: 1.19,
          remainingRp: 98.81,
          usedFrac: 0.0119,
          resetsAt: week.resetsAt,
        },
        WEEK,
        {
          now: observed,
          recent: { points: [...before, ...inside], bucketMs: HOUR, lookback: 24 },
          baseline,
        },
      );
      expect(detail?.projectedPct).toBe(20);
      expect(detail?.projectedRange).toEqual({ lowPct: 20, highPct: 20 });
    });

    test("needs at least three recent buckets", () => {
      const points = hourly([100, 100], now - HOUR);
      const detail = paceDetail(make(0.2), WEEK, {
        now,
        recent: { points, bucketMs: HOUR, lookback: 24 },
        baseline,
      });
      expect(detail?.projectedPct).toBe(40);
      expect(detail?.projectedRange).toBeUndefined();
    });

    test("a baseline from complete daily buckets reproduces the window math", () => {
      // Seven complete days at 24 requests/day = one request per hour. Today's
      // partial bucket is excluded even though it dwarfs the week.
      const days = Array.from({ length: 7 }, (_, index) => ({
        label: "",
        at: Date.parse("2026-11-17T00:00:00Z") + index * DAY,
        requests: 24,
        costRp: 0,
      }));
      const baseline = baselineFromSeries(
        [...days, { label: "", at: now, requests: 10_000, costRp: 0 }],
        DAY,
        now,
      );
      const points = hourly(
        Array.from({ length: 24 }, () => 1),
        now - HOUR,
      );
      const detail = paceDetail(make(0.2), WEEK, {
        now,
        recent: { points, bucketMs: HOUR, lookback: 24 },
        baseline,
      });
      expect(baseline).toEqual({ requests: 168, periodMs: WEEK });
      expect(detail?.projectedPct).toBe(40);
      expect(detail?.projectedRange).toEqual({ lowPct: 40, highPct: 40 });
    });

    test("a baseline inflated by a partial day holds the high end down", () => {
      const points = hourly(
        Array.from({ length: 24 }, () => 2),
        now - HOUR,
      );
      const options = { now, recent: { points, bucketMs: HOUR, lookback: 24 } };
      const exact = paceDetail(make(0.2), WEEK, {
        ...options,
        baseline: { requests: 168, periodMs: WEEK },
      });
      // The same span with a count that includes an extra partial day reads a
      // higher baseline rate, which deflates the recent rate and its high end.
      const inflated = paceDetail(make(0.2), WEEK, {
        ...options,
        baseline: { requests: 224, periodMs: WEEK },
      });
      expect(exact?.projectedRange?.highPct).toBe(60);
      expect(inflated?.projectedRange?.highPct).toBe(50);
    });

    test("slow recent activity keeps the low bound under budget", () => {
      const points = hourly(
        Array.from({ length: 24 }, () => 0.2),
        now - HOUR,
      );
      const detail = paceDetail(make(0.8), WEEK, {
        now,
        recent: { points, bucketMs: HOUR, lookback: 24 },
        baseline,
      });
      // A fifth of the window rate projects 96%, so only the fast bound runs out.
      expect(detail?.projectedRange?.lowPct).toBe(96);
    });

    test("supports daily buckets for the monthly window", () => {
      const DAY = 86_400_000;
      const points = Array.from({ length: 4 }, (_, index) => ({
        label: "",
        at: Date.parse("2026-11-23T00:00:00Z") - (3 - index) * DAY,
        requests: 2,
        costRp: 0,
      }));
      const detail = paceDetail(
        {
          budgetRp: 100,
          usedRp: 10,
          remainingRp: 90,
          usedFrac: 0.1,
          resetsAt: "2026-12-19T00:00:00Z",
        },
        MONTH,
        {
          now,
          recent: { points, bucketMs: DAY, lookback: 7 },
          baseline: { requests: 60, periodMs: MONTH }, // two requests per day
        },
      );
      // 10% used 5 days into a 30-day window; 2 requests/day matches the baseline.
      expect(detail?.projectedPct).toBe(60);
      expect(detail?.projectedRange).toEqual({ lowPct: 60, highPct: 60 });
    });

    test("weekday profile lifts a quiet stretch before a busy weekend", () => {
      const observed = Date.parse("2026-11-27T12:00:00Z"); // Friday noon
      const profile = Array.from({ length: 28 }, (_, index) => {
        const at = Date.parse("2026-11-26T00:00:00Z") - (27 - index) * DAY;
        const weekday = new Date(at).getUTCDay();
        return {
          label: "",
          at,
          requests: weekday === 0 || weekday === 6 ? 20 : 10,
          costRp: 0,
        };
      });
      const points = Array.from({ length: 24 }, (_, index) => ({
        label: "",
        at: observed - (24 - index) * 3_600_000,
        requests: 1,
        costRp: 0,
      }));
      const detail = paceDetail(
        {
          budgetRp: 100,
          usedRp: 20,
          remainingRp: 80,
          usedFrac: 0.2,
          resetsAt: "2026-11-30T12:00:00Z",
        },
        WEEK,
        {
          now: observed,
          recent: { points, bucketMs: 3_600_000, lookback: 24 },
          baseline: { requests: 1, periodMs: 3_600_000 }, // one request per hour
          profile,
        },
      );
      // 4 days in: the flat rate projects 35%, a weekend-weighted rate 45%.
      expect(detail?.projectedRange?.lowPct).toBe(35);
      expect(detail?.projectedRange?.highPct).toBe(45);
      expect(detail?.projectedPct).toBe(41);
    });

    test("a flat weekday profile leaves the projection unchanged", () => {
      const observed = Date.parse("2026-11-27T12:00:00Z");
      const profile = Array.from({ length: 28 }, (_, index) => ({
        label: "",
        at: Date.parse("2026-11-26T00:00:00Z") - (27 - index) * DAY,
        requests: 10,
        costRp: 0,
      }));
      const points = Array.from({ length: 24 }, (_, index) => ({
        label: "",
        at: observed - (24 - index) * 3_600_000,
        requests: 1,
        costRp: 0,
      }));
      const detail = paceDetail(
        {
          budgetRp: 100,
          usedRp: 20,
          remainingRp: 80,
          usedFrac: 0.2,
          resetsAt: "2026-11-30T12:00:00Z",
        },
        WEEK,
        {
          now: observed,
          recent: { points, bucketMs: 3_600_000, lookback: 24 },
          baseline: { requests: 1, periodMs: 3_600_000 },
          profile,
        },
      );
      expect(detail?.projectedPct).toBe(35);
      expect(detail?.projectedRange).toEqual({ lowPct: 35, highPct: 35 });
    });

    test("a zero measured weekday factor falls back to a neutral scale", () => {
      const observed = Date.parse("2026-11-30T00:00:00Z"); // Monday midnight
      const profile = Array.from({ length: 28 }, (_, index) => {
        const at = Date.parse("2026-11-02T00:00:00Z") + index * DAY;
        return {
          label: "",
          at,
          requests: new Date(at).getUTCDay() === 0 ? 0 : 10,
          costRp: 0,
        };
      });
      const points = Array.from({ length: 24 }, (_, index) => ({
        label: "",
        at: observed - (24 - index) * 3_600_000,
        requests: 2,
        costRp: 0,
      }));
      const detail = paceDetail(
        {
          budgetRp: 100,
          usedRp: 20,
          remainingRp: 80,
          usedFrac: 0.2,
          resetsAt: "2026-12-03T12:00:00Z",
        },
        WEEK,
        {
          now: observed,
          recent: { points, bucketMs: 3_600_000, lookback: 24 },
          baseline, // one request per hour
          profile,
        },
      );
      // The stretch the recent rate covers is a Sunday with a zero profile, so
      // the scale stays neutral instead of dividing by zero.
      expect(detail?.projectedPct).toBe(50);
      expect(detail?.projectedRange?.highPct).toBe(60);
    });
  });

  test("stale data keeps the projection from the observation time", () => {
    const observedAt = now - 20 * 60_000;
    const detail = paceDetail(make(0.2), WEEK, { now, observedAt, staleAfterMs: 10 * 60_000 });
    expect(detail?.status).toBe("on-track");
    expect(detail?.stale).toBe(true);
    expect(detail?.dataAgeMs).toBe(20 * 60_000);
    expect(detail?.projectedPct).toBe(40);

    const fresh = paceDetail(make(0.2), WEEK, { now, observedAt: now - 60_000 });
    expect(fresh?.stale).toBe(false);
    expect(fresh?.status).toBe("on-track");
  });

  test("projection ignores the moving clock between refreshes", () => {
    const observedAt = now - 10 * 60_000;
    const first = paceDetail(make(0.2), WEEK, { now, observedAt });
    const later = paceDetail(make(0.2), WEEK, { now: now + 5 * 60_000, observedAt });
    expect(later?.projectedPct).toBe(first?.projectedPct);
    expect(later?.dataAgeMs).toBe(15 * 60_000);
    // The marker still follows the wall clock.
    expect(later?.elapsedPct).toBeGreaterThanOrEqual(first?.elapsedPct ?? 0);
  });

  test("limit reached at full usage", () => {
    const detail = paceDetail(make(1), WEEK, { now });
    expect(detail?.status).toBe("limit-reached");
    expect(detail?.usedPct).toBe(100);
  });

  test("window ended once the reset has passed", () => {
    const detail = paceDetail(make(0.5), WEEK, { now: now + 4 * DAY });
    expect(detail?.status).toBe("window-ended");
    expect(detail?.projectedPct).toBeUndefined();
  });

  test("missing window or reset", () => {
    expect(paceDetail(undefined, WEEK, { now })).toBeUndefined();
    expect(paceDetail({ ...make(0.5), resetsAt: undefined }, WEEK, { now })).toBeUndefined();
    expect(paceDetail(make(0.5), 0, { now })).toBeUndefined();
  });

  test("rejects a non-finite budget fraction and clamps a negative one", () => {
    expect(paceDetail({ ...make(0.2), usedFrac: Number.NaN }, WEEK, { now })).toBeUndefined();
    const negative = paceDetail({ ...make(0.2), usedFrac: -0.1 }, WEEK, { now });
    expect(negative?.usedPct).toBe(0);
    expect(negative?.projectedPct).toBe(0);
    expect(negative?.status).toBe("on-track");
  });
});

describe("baselineFromSeries", () => {
  const DAY = 86_400_000;
  const observedAt = Date.parse("2026-11-24T18:00:00Z");
  const day = (at: number, requests: number) => ({ label: "", at, requests, costRp: 0 });

  test("sums complete buckets and spans exactly their time", () => {
    const points = [
      day(Date.parse("2026-11-21T00:00:00Z"), 10),
      day(Date.parse("2026-11-22T00:00:00Z"), 20),
      day(Date.parse("2026-11-23T00:00:00Z"), 30),
      // Today's bucket is still filling, so neither count nor span includes it.
      day(Date.parse("2026-11-24T00:00:00Z"), 1_000),
    ];
    expect(baselineFromSeries(points, DAY, observedAt)).toEqual({
      requests: 60,
      periodMs: 3 * DAY,
    });
  });

  test("ignores buckets without a timestamp", () => {
    const points = [
      day(Date.parse("2026-11-23T00:00:00Z"), 10),
      { label: "", requests: 5, costRp: 0 },
    ];
    expect(baselineFromSeries(points, DAY, observedAt)).toEqual({ requests: 10, periodMs: DAY });
  });

  test("missing buckets or duration", () => {
    expect(baselineFromSeries([], DAY, observedAt)).toBeUndefined();
    expect(baselineFromSeries([day(observedAt, 5)], 0, observedAt)).toBeUndefined();
  });
});

describe("weekdayProfile", () => {
  const observedAt = Date.parse("2026-11-27T12:00:00Z");
  const profileDays = Array.from({ length: 28 }, (_, index) => {
    const at = Date.parse("2026-11-26T00:00:00Z") - (27 - index) * 86_400_000;
    const weekday = new Date(at).getUTCDay();
    return {
      label: "",
      at,
      requests: weekday === 0 || weekday === 6 ? 20 : 10,
      costRp: 0,
    };
  });

  test("normalizes each weekday mean to 1", () => {
    const profile = weekdayProfile(profileDays, observedAt);
    const overall = 90 / 7;
    expect(profile?.[1]).toBeCloseTo(10 / overall, 5);
    expect(profile?.[0]).toBeCloseTo(20 / overall, 5);
    expect(profile?.[6]).toBeCloseTo(20 / overall, 5);
  });

  test("needs three complete days per weekday", () => {
    expect(weekdayProfile(profileDays.slice(-7), observedAt)).toBeUndefined();
    expect(weekdayProfile(profileDays.slice(-21), observedAt)).toBeDefined();
  });

  test("ignores the partial last day", () => {
    const partial = [
      ...profileDays,
      { label: "", at: Date.parse("2026-11-27T00:00:00Z"), requests: 1_000, costRp: 0 },
    ];
    const profile = weekdayProfile(partial, observedAt);
    expect(profile?.[5]).toBeCloseTo(10 / (90 / 7), 5);
  });
});
