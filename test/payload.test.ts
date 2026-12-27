import { describe, expect, test } from "bun:test";
import { buildSnapshot, type KenariData } from "../lib/payload.js";
import { summarize } from "../lib/usage.js";
import { DEFAULT_SETTINGS } from "../types/config.js";

const NOW = Date.parse("2026-11-24T10:30:00Z");
const DAY_MS = 86_400_000;

function baseData(overrides: Partial<KenariData> = {}): KenariData {
  return {
    usage: {},
    series: {},
    localUsage: summarize([]),
    errors: [],
    fetchedAt: NOW,
    quotaFetchedAt: NOW,
    usageSyncedAt: NOW,
    seriesFetchedAt: NOW,
    ready: true,
    ...overrides,
  };
}

describe("buildSnapshot", () => {
  test("builds plan windows with tone and pace", () => {
    const snapshot = buildSnapshot(
      DEFAULT_SETTINGS,
      baseData({
        plan: {
          name: "Indie",
          windows: {
            week: {
              budgetRp: 100_000,
              usedRp: 50_000,
              remainingRp: 50_000,
              usedFrac: 0.5,
              resetsAt: new Date(NOW + DAY_MS).toISOString(),
            },
          },
        },
      }),
      NOW,
    );
    expect(snapshot.plan?.name).toBe("Indie");
    const week = snapshot.plan?.windows.week;
    expect(week?.usedPct).toBe(50);
    expect(week?.tone).toBe("success");
    expect(week?.pace?.status).toBe("on-track");
  });

  test("picks danger tone near the limit and omits missing plan", () => {
    const snapshot = buildSnapshot(
      DEFAULT_SETTINGS,
      baseData({
        plan: {
          windows: {
            month: {
              budgetRp: 100,
              usedRp: 95,
              remainingRp: 5,
              usedFrac: 0.95,
              resetsAt: new Date(NOW + 5 * DAY_MS).toISOString(),
            },
          },
        },
      }),
      NOW,
    );
    expect(snapshot.plan?.windows.month?.tone).toBe("danger");
    expect(snapshot.plan?.windows.week).toBeUndefined();

    const empty = buildSnapshot(DEFAULT_SETTINGS, baseData(), NOW);
    expect(empty.plan).toBeUndefined();
    expect(empty.catalog).toEqual([]);
  });

  test("passes weekly reset status through to the snapshot", () => {
    const snapshot = buildSnapshot(
      DEFAULT_SETTINGS,
      baseData({
        plan: {
          windows: {},
          weeklyReset: { available: true, refillRp: 12_000 },
        },
      }),
      NOW,
    );
    expect(snapshot.plan?.weeklyReset?.available).toBe(true);
    expect(snapshot.plan?.weeklyReset?.refillRp).toBe(12_000);
  });

  test("forwards catalog meta and local usage", () => {
    const snapshot = buildSnapshot(
      { ...DEFAULT_SETTINGS, currency: "USD" },
      baseData({
        catalog: { models: [], usdIdrRate: 18_000, freeTier: { rpm: 5, daily: 50 } },
      }),
      NOW,
    );
    expect(snapshot.catalogMeta?.usdIdrRate).toBe(18_000);
    expect(snapshot.catalogMeta?.freeTier).toEqual({ rpm: 5, daily: 50 });
    expect(snapshot.settings.currency).toBe("USD");
    expect(snapshot.localUsage.today.tokens).toBe(0);
    expect(snapshot.notifications).toEqual({ active: [], history: [], lastSeenAt: 0 });
  });

  test("forwards the series fetch timestamp", () => {
    const snapshot = buildSnapshot(
      DEFAULT_SETTINGS,
      baseData({ seriesFetchedAt: NOW - 60_000 }),
      NOW,
    );
    expect(snapshot.seriesFetchedAt).toBe(NOW - 60_000);
  });

  test("forwards the plugin version when present", () => {
    const snapshot = buildSnapshot(DEFAULT_SETTINGS, baseData({ version: "1.1.0" }), NOW);
    expect(snapshot.version).toBe("1.1.0");
    const unknown = buildSnapshot(DEFAULT_SETTINGS, baseData(), NOW);
    expect(unknown.version).toBeUndefined();
  });

  test("forwards quota fetch time and usage sync metadata", () => {
    const snapshot = buildSnapshot(
      DEFAULT_SETTINGS,
      baseData({
        quotaFetchedAt: NOW - 10_000,
        usage: {
          today: {
            requests: 1,
            input: 0,
            tokens: 0,
            cached: 0,
            costRp: 1,
            catalogRp: 1,
            byModel: [],
          },
        },
      }),
      NOW,
    );
    expect(snapshot.quotaFetchedAt).toBe(NOW - 10_000);
    expect(snapshot.usageMeta?.today).toEqual({ syncedAt: NOW, estimated: false });
  });
});
