import { describe, expect, test } from "bun:test";
import type { Schema } from "effect";
import type { SettingsStore } from "../lib/config.js";
import { loadSeriesCache, parseSeriesCache, saveSeriesCache } from "../lib/series-cache.js";
import type { UsagePoint } from "../types/snapshot.js";

const NOW = 1_790_000_000_000;

const POINT: UsagePoint = {
  label: "11:00",
  at: NOW,
  requests: 3,
  costRp: 1200,
  catalogRp: 2400,
};

function memoryStore(initial?: Record<string, Schema.Json>): SettingsStore {
  const values = new Map<string, Schema.Json>(Object.entries(initial ?? {}));
  return {
    get: async (key) => values.get(key),
    set: async (key, value) => {
      values.set(key, value);
    },
  };
}

describe("parseSeriesCache", () => {
  test("parses a stored cache entry with all ranges", () => {
    const cache = parseSeriesCache({
      fetchedAt: NOW,
      data: { today: [POINT], "24h": [POINT], "7d": [], "30d": [POINT] },
    });
    expect(cache?.fetchedAt).toBe(NOW);
    expect(cache?.data["24h"]).toHaveLength(1);
    expect(cache?.data["24h"]?.[0]).toMatchObject({
      label: "11:00",
      requests: 3,
      costRp: 1200,
      catalogRp: 2400,
    });
    expect(cache?.data["7d"]).toEqual([]);
    expect(cache?.data.today?.[0]?.at).toBe(NOW);
  });

  test("drops points missing required fields, keeps the rest", () => {
    const cache = parseSeriesCache({
      fetchedAt: NOW,
      data: {
        "24h": [POINT, { ...POINT, label: undefined }, { ...POINT, requests: "many" }, null],
      },
    });
    expect(cache?.data["24h"]?.map((point) => point.label)).toEqual(["11:00"]);
  });

  test("missing ranges stay absent", () => {
    const cache = parseSeriesCache({ fetchedAt: NOW, data: { today: [POINT] } });
    expect(cache?.data.today).toHaveLength(1);
    expect(cache?.data["7d"]).toBeUndefined();
    expect(cache?.data["30d"]).toBeUndefined();
  });

  test("malformed envelopes yield undefined", () => {
    expect(parseSeriesCache(undefined)).toBeUndefined();
    expect(parseSeriesCache(null)).toBeUndefined();
    expect(parseSeriesCache({ fetchedAt: Number.NaN, data: {} })).toBeUndefined();
    expect(parseSeriesCache({ fetchedAt: NOW })).toBeUndefined();
    expect(parseSeriesCache({ fetchedAt: NOW, data: "nope" })).toBeUndefined();
  });
});

describe("series cache storage", () => {
  test("round-trips through the store", async () => {
    const storage = memoryStore();
    await saveSeriesCache(storage, { fetchedAt: NOW, data: { "24h": [POINT] } });
    const loaded = await loadSeriesCache(storage);
    expect(loaded?.fetchedAt).toBe(NOW);
    expect(loaded?.data["24h"]).toHaveLength(1);
    expect(loaded?.data["24h"]?.[0]?.label).toBe("11:00");
  });

  test("empty store loads as undefined", async () => {
    expect(await loadSeriesCache(memoryStore())).toBeUndefined();
  });
});
