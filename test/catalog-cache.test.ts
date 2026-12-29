import { describe, expect, test } from "bun:test";
import type { Schema } from "effect";
import { loadCatalogCache, parseCatalogCache, saveCatalogCache } from "../lib/catalog-cache.js";
import type { SettingsStore } from "../lib/config.js";
import type { CatalogData } from "../types/snapshot.js";

const NOW = 1_790_000_000_000;

const MODEL = {
  rank: 1,
  id: "claude-sonnet-5",
  name: "Claude Sonnet 5",
  provider: "anthropic",
  free: false,
  subscriberOnly: false,
  included: false,
  inputModalities: ["text", "image"],
  outputModalities: ["text"],
  reasoning: true,
  reasoningOptions: ["low", "medium"],
  toolCall: true,
  pricing: { inputPerM: 25_000, outputPerM: 125_000, cacheReadPerM: 10_000 },
  originalPricing: { inputPerM: 31_250, outputPerM: 156_250, cacheReadPerM: 12_500 },
  contextLength: 1_000_000,
  discountPct: 20,
  promoTeaser: "20% off this week",
};

const DATA: CatalogData = {
  models: [
    {
      ...MODEL,
      inputModalities: [...MODEL.inputModalities],
      outputModalities: [...MODEL.outputModalities],
      reasoningOptions: ["low", "medium"],
      pricing: { ...MODEL.pricing },
    },
  ],
  usdIdrRate: 18_000,
  freeTier: { rpm: 5, daily: 50 },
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

describe("parseCatalogCache", () => {
  test("parses a stored cache entry with models and meta", () => {
    const cache = parseCatalogCache({ fetchedAt: NOW, data: DATA });
    expect(cache?.fetchedAt).toBe(NOW);
    expect(cache?.data.models).toHaveLength(1);
    expect(cache?.data.models[0]).toMatchObject({
      id: "claude-sonnet-5",
      name: "Claude Sonnet 5",
      provider: "anthropic",
      reasoningOptions: ["low", "medium"],
      pricing: { inputPerM: 25_000, outputPerM: 125_000, cacheReadPerM: 10_000 },
      originalPricing: { inputPerM: 31_250, outputPerM: 156_250, cacheReadPerM: 12_500 },
      discountPct: 20,
    });
    expect(cache?.data.usdIdrRate).toBe(18_000);
    expect(cache?.data.freeTier).toEqual({ rpm: 5, daily: 50 });
  });

  test("drops rows missing identity or pricing, keeps the rest", () => {
    const cache = parseCatalogCache({
      fetchedAt: NOW,
      data: {
        models: [MODEL, { ...MODEL, id: undefined }, { ...MODEL, pricing: undefined }, null],
        usdIdrRate: 18_000,
      },
    });
    expect(cache?.data.models.map((model) => model.id)).toEqual(["claude-sonnet-5"]);
  });

  test("filters unknown reasoning options and string lists", () => {
    const cache = parseCatalogCache({
      fetchedAt: NOW,
      data: {
        models: [
          {
            ...MODEL,
            reasoningOptions: ["low", "ultra", 3, null],
            inputModalities: ["text", 7],
          },
        ],
        usdIdrRate: 18_000,
      },
    });
    expect(cache?.data.models[0]?.reasoningOptions).toEqual(["low"]);
    expect(cache?.data.models[0]?.inputModalities).toEqual(["text"]);
  });

  test("derives included from free or subscriber-only flags", () => {
    const cache = parseCatalogCache({
      fetchedAt: NOW,
      data: {
        models: [
          { ...MODEL, id: "free-one", free: true, included: false },
          { ...MODEL, id: "sub-one", subscriberOnly: true },
        ],
        usdIdrRate: 18_000,
      },
    });
    expect(cache?.data.models.map((model) => model.included)).toEqual([true, true]);
  });

  test("malformed envelopes yield undefined", () => {
    expect(parseCatalogCache(undefined)).toBeUndefined();
    expect(parseCatalogCache(null)).toBeUndefined();
    expect(parseCatalogCache({ fetchedAt: Number.NaN, data: DATA })).toBeUndefined();
    expect(parseCatalogCache({ fetchedAt: NOW })).toBeUndefined();
    expect(parseCatalogCache({ fetchedAt: NOW, data: { models: "nope" } })).toBeUndefined();
  });
});

describe("catalog cache storage", () => {
  test("round-trips through the store", async () => {
    const storage = memoryStore();
    await saveCatalogCache(storage, { fetchedAt: NOW, data: DATA });
    const loaded = await loadCatalogCache(storage);
    expect(loaded?.fetchedAt).toBe(NOW);
    expect(loaded?.data.models).toHaveLength(1);
    expect(loaded?.data.models[0]?.id).toBe("claude-sonnet-5");
    expect(loaded?.data.usdIdrRate).toBe(18_000);
  });

  test("empty store loads as undefined", async () => {
    expect(await loadCatalogCache(memoryStore())).toBeUndefined();
  });
});
