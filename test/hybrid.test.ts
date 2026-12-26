import { describe, expect, test } from "bun:test";
import { mergeUsage } from "../lib/hybrid.js";
import type { ModelUsage, UsageSlice, UsageSummary } from "../lib/usage.js";
import type { CatalogData, CatalogModel, UsageBlock, UsageModel } from "../types/snapshot.js";

const NOW = Date.parse("2026-11-24T10:30:00Z");

function slice(overrides: Partial<UsageSlice> = {}): UsageSlice {
  return {
    sessions: 0,
    cost: 0,
    tokens: 0,
    input: 0,
    output: 0,
    reasoning: 0,
    cache: 0,
    byModel: {},
    ...overrides,
  };
}

function summary(overrides: Partial<UsageSummary> = {}): UsageSummary {
  return {
    today: slice(),
    last24h: slice(),
    last7d: slice(),
    last30d: slice(),
    ...overrides,
  };
}

function modelUsage(overrides: Partial<ModelUsage> = {}): ModelUsage {
  return {
    cost: 0,
    tokens: 0,
    input: 0,
    output: 0,
    reasoning: 0,
    cache: 0,
    sessions: 0,
    ...overrides,
  };
}

const catalogModel: CatalogModel = {
  rank: 1,
  id: "deepseek-v4",
  name: "DeepSeek V4",
  provider: "deepseek",
  free: false,
  subscriberOnly: false,
  included: false,
  inputModalities: ["text"],
  outputModalities: ["text"],
  reasoning: true,
  reasoningOptions: [],
  toolCall: true,
  pricing: { inputPerM: 10_000, outputPerM: 30_000, cacheReadPerM: 500 },
};

const catalog: CatalogData = {
  usdIdrRate: 18_000,
  models: [catalogModel],
};

const kenariRow: UsageModel = {
  model: "deepseek-v4",
  requests: 10,
  input: 1_000,
  tokens: 1_500,
  cached: 200,
  costRp: 100,
  catalogRp: 200,
};

const block: UsageBlock = {
  requests: 10,
  input: 1_000,
  tokens: 1_500,
  cached: 200,
  costRp: 100,
  catalogRp: 200,
  byModel: [kenariRow],
};

describe("mergeUsage", () => {
  test("adds catalog-priced deltas between syncs without touching requests", () => {
    const baseline = summary({
      today: slice({
        byModel: {
          "kenari/deepseek-v4": modelUsage({
            input: 1_000_000,
            output: 1_000_000,
            cache: 2_000_000,
            tokens: 2_000_000,
            sessions: 1,
          }),
        },
      }),
    });
    const local = summary({
      today: slice({
        byModel: {
          "kenari/deepseek-v4": modelUsage({
            input: 2_000_000,
            output: 2_000_000,
            cache: 4_000_000,
            tokens: 4_000_000,
            sessions: 1,
          }),
        },
      }),
    });
    const merged = mergeUsage({
      kenari: { today: block },
      local,
      baseline,
      catalog,
      syncedAt: NOW,
    });
    const today = merged.usage.today;
    expect(today?.requests).toBe(10);
    expect(today?.input).toBe(1_000 + 1_000_000);
    expect(today?.tokens).toBe(1_500 + 2_000_000);
    expect(today?.cached).toBe(200 + 2_000_000);
    // 1M input * 10_000 + 1M output * 30_000 + 2M cache * 500 = 41_000
    expect(today?.costRp).toBeCloseTo(100 + 41_000);
    expect(today?.catalogRp).toBeCloseTo(200 + 41_000);
    expect(today?.byModel[0]?.input).toBe(1_000 + 1_000_000);
    expect(today?.byModel[0]?.tokens).toBe(1_500 + 2_000_000);
    expect(today?.byModel[0]?.costRp).toBeCloseTo(100 + 41_000);
    expect(today?.byModel[0]?.catalogRp).toBeCloseTo(200 + 41_000);
    expect(merged.meta.today).toEqual({ syncedAt: NOW, estimated: true });
    expect(merged.usage["24h"]).toBeUndefined();
    expect(merged.usage["7d"]).toBeUndefined();
  });

  test("reports actual values when no activity happened since the sync", () => {
    const local = summary({
      today: slice({ byModel: { "kenari/deepseek-v4": modelUsage({ input: 100 }) } }),
    });
    const merged = mergeUsage({
      kenari: { today: block },
      local,
      baseline: local,
      catalog,
      syncedAt: NOW,
    });
    expect(merged.usage.today).toEqual(block);
    expect(merged.meta.today).toEqual({ syncedAt: NOW, estimated: false });
  });

  test("unknown models add tokens but zero cost until the next sync", () => {
    const baseline = summary();
    const local = summary({
      today: slice({
        byModel: {
          "kenari/brand-new": modelUsage({ input: 1_000_000, tokens: 1_000_000 }),
        },
      }),
    });
    const merged = mergeUsage({
      kenari: { today: block },
      local,
      baseline,
      catalog,
      syncedAt: NOW,
    });
    expect(merged.usage.today?.input).toBe(1_000 + 1_000_000);
    expect(merged.usage.today?.tokens).toBe(1_500 + 1_000_000);
    expect(merged.usage.today?.costRp).toBe(100);
    expect(merged.usage.today?.catalogRp).toBe(200);
    expect(merged.usage.today?.byModel).toHaveLength(1);
    expect(merged.meta.today?.estimated).toBe(false);
  });

  test("BYOK and route models are never priced from the catalog", () => {
    const routeCatalog: CatalogData = {
      usdIdrRate: 18_000,
      models: [
        {
          ...catalogModel,
          id: "cheap-first",
        },
      ],
    };
    const local = summary({
      today: slice({
        byModel: {
          "kenari/route/cheap-first": modelUsage({ input: 1_000_000, tokens: 1_000_000 }),
          "kenari/byok/openai/cheap-first": modelUsage({ input: 1_000_000, tokens: 1_000_000 }),
        },
      }),
    });
    const merged = mergeUsage({
      kenari: { today: block },
      local,
      baseline: summary(),
      catalog: routeCatalog,
      syncedAt: NOW,
    });
    expect(merged.usage.today?.costRp).toBe(100);
    expect(merged.usage.today?.catalogRp).toBe(200);
    expect(merged.usage.today?.input).toBe(1_000 + 2_000_000);
    expect(merged.meta.today?.estimated).toBe(false);
  });

  test("ignores sessions from other providers", () => {
    const local = summary({
      today: slice({
        byModel: {
          "openai/deepseek-v4": modelUsage({
            input: 1_000_000,
            output: 1_000_000,
            tokens: 2_000_000,
          }),
        },
      }),
    });
    const merged = mergeUsage({
      kenari: { today: block },
      local,
      baseline: summary(),
      catalog,
      syncedAt: NOW,
    });
    expect(merged.usage.today).toEqual(block);
    expect(merged.meta.today?.estimated).toBe(false);
  });

  test("clamps per-model deltas at zero across a range rollover", () => {
    const baseline = summary({
      today: slice({
        byModel: { "kenari/deepseek-v4": modelUsage({ input: 2_000_000, tokens: 2_000_000 }) },
      }),
    });
    const local = summary({
      today: slice({
        byModel: { "kenari/deepseek-v4": modelUsage({ input: 1_000_000, tokens: 1_000_000 }) },
      }),
    });
    const merged = mergeUsage({
      kenari: { today: block },
      local,
      baseline,
      catalog,
      syncedAt: NOW,
    });
    expect(merged.usage.today?.input).toBe(1_000);
    expect(merged.usage.today?.tokens).toBe(1_500);
    expect(merged.usage.today?.costRp).toBe(100);
    expect(merged.meta.today?.estimated).toBe(false);
  });

  test("keeps cost frozen when the catalog is missing", () => {
    const local = summary({
      today: slice({
        byModel: {
          "kenari/deepseek-v4": modelUsage({ input: 1_000_000, tokens: 1_000_000 }),
        },
      }),
    });
    const merged = mergeUsage({
      kenari: { today: block },
      local,
      baseline: summary(),
      syncedAt: NOW,
    });
    expect(merged.usage.today?.input).toBe(1_000 + 1_000_000);
    expect(merged.usage.today?.costRp).toBe(100);
    expect(merged.usage.today?.catalogRp).toBe(200);
    expect(merged.meta.today?.estimated).toBe(false);
  });

  test("matches Kenari rows and catalog entries by bare id after an exact miss", () => {
    const prefixed: UsageBlock = {
      ...block,
      byModel: [{ ...kenariRow, model: "kenari/deepseek-v4" }],
    };
    const prefixedCatalog: CatalogData = {
      usdIdrRate: 18_000,
      models: [{ ...catalogModel, id: "provider/deepseek-v4" }],
    };
    const local = summary({
      today: slice({
        byModel: {
          "kenari/deepseek-v4": modelUsage({
            input: 1_000_000,
            output: 1_000_000,
            tokens: 2_000_000,
          }),
        },
      }),
    });
    const merged = mergeUsage({
      kenari: { today: prefixed },
      local,
      baseline: summary(),
      catalog: prefixedCatalog,
      syncedAt: NOW,
    });
    expect(merged.usage.today?.costRp).toBeCloseTo(100 + 40_000);
    expect(merged.usage.today?.byModel[0]?.model).toBe("kenari/deepseek-v4");
    expect(merged.usage.today?.byModel[0]?.costRp).toBeCloseTo(100 + 40_000);
    expect(merged.meta.today?.estimated).toBe(true);
  });

  test("adds a catalog-priced row for a model used after the sync", () => {
    const local = summary({
      today: slice({
        byModel: {
          "kenari/other-model": modelUsage({
            input: 1_000_000,
            output: 1_000_000,
            tokens: 2_000_000,
          }),
        },
      }),
    });
    const otherCatalog: CatalogData = {
      usdIdrRate: 18_000,
      models: [{ ...catalogModel, id: "other-model" }],
    };
    const merged = mergeUsage({
      kenari: { today: block },
      local,
      baseline: summary(),
      catalog: otherCatalog,
      syncedAt: NOW,
    });
    expect(merged.usage.today?.byModel).toHaveLength(2);
    const added = merged.usage.today?.byModel[1];
    expect(added?.model).toBe("other-model");
    expect(added?.requests).toBe(0);
    expect(added?.costRp).toBeCloseTo(40_000);
    expect(merged.usage.today?.costRp).toBeCloseTo(100 + 40_000);
  });

  test("uses the last24h local slice for the 24h range", () => {
    const local = summary({
      last24h: slice({
        byModel: {
          "kenari/deepseek-v4": modelUsage({ input: 1_000_000, tokens: 1_000_000 }),
        },
      }),
      today: slice(),
    });
    const merged = mergeUsage({
      kenari: { "24h": block, today: block },
      local,
      baseline: summary(),
      catalog,
      syncedAt: NOW,
    });
    expect(merged.usage["24h"]?.costRp).toBeCloseTo(100 + 10_000);
    expect(merged.meta["24h"]?.estimated).toBe(true);
    expect(merged.usage.today).toEqual(block);
    expect(merged.meta.today?.estimated).toBe(false);
  });

  test("returns Kenari blocks untouched before the first sync", () => {
    const merged = mergeUsage({
      kenari: { today: block },
      local: summary(),
      syncedAt: 0,
    });
    expect(merged.usage.today).toEqual(block);
    expect(merged.meta).toEqual({});
  });

  test("marks blocks as actual when synced without a baseline", () => {
    const merged = mergeUsage({
      kenari: { today: block },
      local: summary(),
      catalog,
      syncedAt: NOW,
    });
    expect(merged.usage.today).toEqual(block);
    expect(merged.meta.today).toEqual({ syncedAt: NOW, estimated: false });
  });
});
