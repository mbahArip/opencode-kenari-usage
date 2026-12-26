import { describe, expect, test } from "bun:test";
import { buildSnapshot, type KenariData } from "../lib/payload.js";
import { summarize } from "../lib/usage.js";
import { Kenari, Ockq } from "../rpc.js";
import { DEFAULT_SETTINGS } from "../types/config.js";

const kenariLike: KenariData = {
  plan: {
    name: "Indie",
    endsAt: "2026-12-20T00:00:00Z",
    alertPct: 80,
    windows: {
      week: {
        budgetRp: 75000,
        usedRp: 34000,
        remainingRp: 41000,
        usedFrac: 0.4533,
        resetsAt: "2026-12-01T00:00:00Z",
      },
      month: {
        budgetRp: 300000,
        usedRp: 120000,
        remainingRp: 180000,
        usedFrac: 0.4,
        resetsAt: "2026-12-20T00:00:00Z",
      },
    },
  },
  coupon: { name: "Launch", expiresAt: "2026-12-05T00:00:00Z", remainingRp: 50000 },
  balance: { balanceRp: 25000, availableRp: 24998.5, reservedRp: 1.5 },
  usage: {
    "24h": {
      requests: 13,
      input: 1250,
      tokens: 1900,
      cached: 400,
      costRp: 1.5,
      catalogRp: 3.6,
      byModel: [
        {
          model: "kenari/muse-spark",
          requests: 12,
          input: 1200,
          tokens: 1800,
          cached: 400,
          costRp: 1.5,
          catalogRp: 3.5,
        },
      ],
    },
  },
  series: {
    "24h": [
      { label: "11:00", at: 1790000000000, requests: 1, costRp: 2 },
      { label: "12:00", at: 1790003600000, requests: 3, costRp: 4 },
    ],
    "7d": [{ label: "Nov 24", at: 1790000000000, requests: 6, costRp: 6 }],
  },
  catalog: {
    models: [
      {
        rank: 1,
        id: "claude-sonnet-5",
        name: "Claude Sonnet 5",
        provider: "anthropic",
        free: false,
        subscriberOnly: false,
        included: false,
        contextLength: 1000000,
        maxOutputTokens: 128000,
        inputModalities: ["text", "image"],
        outputModalities: ["text"],
        reasoning: true,
        reasoningOptions: [],
        toolCall: true,
        pricing: { inputPerM: 25000, outputPerM: 125000 },
      },
    ],
    usdIdrRate: 18000,
    freeTier: { rpm: 5, daily: 50 },
  },
  localUsage: summarize([]),
  errors: [],
  fetchedAt: 1790000000000,
  quotaFetchedAt: 1790000000000,
  usageSyncedAt: 1790000000000,
  seriesFetchedAt: 1790000000000,
  ready: true,
};

describe("snapshot contract", () => {
  test("buildSnapshot output matches the GUI payload shape", () => {
    const snapshot = buildSnapshot(DEFAULT_SETTINGS, kenariLike, 1790000000000);
    expect(snapshot.ready).toBe(true);
    expect(snapshot.fetchedAt).toBe(1790000000000);
    expect(snapshot.quotaFetchedAt).toBe(1790000000000);
    expect(snapshot.seriesFetchedAt).toBe(1790000000000);
    expect(snapshot.usageMeta?.["24h"]).toEqual({
      syncedAt: 1790000000000,
      estimated: false,
    });
    expect(snapshot.usage["24h"]?.requests).toBe(13);
    expect(snapshot.series["24h"]?.length).toBe(2);
    expect(snapshot.balance?.availableRp).toBeCloseTo(24998.5);
    expect(snapshot.catalog[0]?.id).toBe("claude-sonnet-5");
    expect(snapshot.catalogMeta?.usdIdrRate).toBe(18000);
  });

  test("snapshot with no data still matches the GUI payload shape", () => {
    const snapshot = buildSnapshot(
      DEFAULT_SETTINGS,
      {
        usage: {},
        series: {},
        localUsage: summarize([]),
        errors: ["kenari api key is not set — add it in Settings"],
        fetchedAt: 0,
        quotaFetchedAt: 0,
        usageSyncedAt: 0,
        seriesFetchedAt: 0,
        ready: true,
      },
      1790000000000,
    );
    expect(snapshot.usage["24h"]).toBeUndefined();
    expect(snapshot.usageMeta).toBeUndefined();
    expect(snapshot.errors[0]).toContain("api key");
    expect(snapshot.ready).toBe(true);
  });

  test("RPC ids keep the legacy namespace", () => {
    expect(Ockq.id).toBe("ockq");
    expect(Kenari.id).toBe("ockq.snapshot");
  });
});
