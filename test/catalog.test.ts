import { describe, expect, test } from "bun:test";
import { parseCatalog } from "../lib/kenari.js";

const modelsBody = {
  object: "list",
  data: [
    {
      id: "claude-sonnet-5",
      name: "Claude Sonnet 5",
      owned_by: "anthropic",
      endpoints: ["chat"],
      context_length: 1_000_000,
      max_output_tokens: 128_000,
      modalities: { input: ["text", "image"], output: ["text"] },
      reasoning: true,
      reasoning_options: ["low", "medium", "high", "xhigh", "max"],
      tool_call: true,
      sunset_at: null,
      pricing: { input: 25_000_000_000, output: 125_000_000_000, free: false, tiers: [] },
    },
    {
      id: "glm-4-7-flash:free",
      name: "GLM-4.7-Flash (Free)",
      owned_by: "z-ai",
      endpoints: ["chat"],
      modalities: { input: ["text"], output: ["text"] },
      pricing: { input: 1_100_000_000, output: 7_700_000_000, free: true, tiers: [] },
    },
    {
      id: "nano-banana-3",
      name: "Nano Banana 3",
      owned_by: "google",
      endpoints: ["images"],
      pricing: { input: 0, output: 0, free: false, tiers: [] },
    },
  ],
};

const pricingBody = {
  usd_idr_rate: 18_000,
  free_tier: { rpm: 5, daily: 50 },
  items: [
    {
      model: "claude-sonnet-5",
      display_name: "Claude Sonnet 5",
      provider: "anthropic",
      free: false,
      subscriber_only: false,
      price_in_micro_idr_per_1m: 25_000_000_000,
      price_out_micro_idr_per_1m: 125_000_000_000,
      price_cached_micro_idr_per_1m: 10_000_000_000,
      price_cache_write_micro_idr_per_1m: null,
      market_in_micro_idr_per_1m: null,
      market_out_micro_idr_per_1m: null,
      price_tiers: [],
      promo: { percent: 20 },
      promo_teaser: "20% off this week",
    },
    {
      model: "glm-4-7-flash:free",
      display_name: "GLM-4.7-Flash (Free)",
      provider: "z-ai",
      free: true,
      subscriber_only: false,
      price_in_micro_idr_per_1m: 1_100_000_000,
      price_out_micro_idr_per_1m: 7_700_000_000,
      price_tiers: [],
      promo: null,
      promo_teaser: null,
    },
  ],
};

describe("parseCatalog", () => {
  test("keeps chat models and maps pricing, free and discount", () => {
    const catalog = parseCatalog(modelsBody, pricingBody);
    expect(catalog.usdIdrRate).toBe(18_000);
    expect(catalog.freeTier).toEqual({ rpm: 5, daily: 50 });
    expect(catalog.models.map((model) => model.id)).toEqual([
      "claude-sonnet-5",
      "glm-4-7-flash:free",
    ]);

    const paid = catalog.models[0];
    expect(paid?.rank).toBe(1);
    expect(paid?.name).toBe("Claude Sonnet 5");
    expect(paid?.provider).toBe("anthropic");
    expect(paid?.pricing.inputPerM).toBeCloseTo(25_000);
    expect(paid?.pricing.outputPerM).toBeCloseTo(125_000);
    expect(paid?.pricing.cacheReadPerM).toBeCloseTo(10_000);
    expect(paid?.included).toBe(false);
    expect(paid?.discountPct).toBe(20);
    expect(paid?.promoTeaser).toBe("20% off this week");
    expect(paid?.contextLength).toBe(1_000_000);
    expect(paid?.toolCall).toBe(true);
    expect(paid?.reasoning).toBe(true);
    expect(paid?.reasoningOptions).toEqual(["low", "medium", "high", "xhigh", "max"]);

    const free = catalog.models[1];
    expect(free?.rank).toBe(2);
    expect(free?.free).toBe(true);
    expect(free?.included).toBe(true);
    expect(free?.discountPct).toBeUndefined();
    expect(free?.reasoningOptions).toEqual([]);
  });

  test("keeps only known reasoning levels", () => {
    const catalog = parseCatalog(
      {
        data: [
          {
            id: "m3",
            name: "M3",
            owned_by: "acme",
            endpoints: ["chat"],
            reasoning: true,
            reasoning_options: ["low", "ultra", "max", 3, null],
          },
        ],
      },
      {},
    );
    expect(catalog.models[0]?.reasoningOptions).toEqual(["low", "max"]);
  });

  test("absent reasoning options become an empty list", () => {
    const catalog = parseCatalog(
      { data: [{ id: "m4", name: "M4", owned_by: "acme", endpoints: ["chat"], reasoning: true }] },
      {},
    );
    expect(catalog.models[0]?.reasoningOptions).toEqual([]);
  });

  test("marks subscriber-only models as included", () => {
    const catalog = parseCatalog(
      { data: [{ id: "m1", name: "M1", owned_by: "kenari", endpoints: ["chat"] }] },
      {
        usd_idr_rate: 18_000,
        items: [
          {
            model: "m1",
            display_name: "M1",
            provider: "kenari",
            free: false,
            subscriber_only: true,
            price_in_micro_idr_per_1m: 1_000_000_000,
            price_out_micro_idr_per_1m: 2_000_000_000,
            price_tiers: [],
          },
        ],
      },
    );
    expect(catalog.models[0]?.subscriberOnly).toBe(true);
    expect(catalog.models[0]?.included).toBe(true);
  });

  test("keeps discounted pricing alongside the promo original price", () => {
    const catalog = parseCatalog(
      {
        data: [
          {
            id: "deepseek-v4-1-flash-1214",
            name: "DeepSeek V4.1 Flash 1214",
            owned_by: "deepseek",
            endpoints: ["chat"],
            pricing: { input: 1_625_000_000, output: 3_000_000_000, free: false },
          },
        ],
      },
      {
        usd_idr_rate: 18_000,
        items: [
          {
            model: "deepseek-v4-1-flash-1214",
            display_name: "DeepSeek V4.1 Flash 1214",
            provider: "deepseek",
            free: false,
            subscriber_only: false,
            price_in_micro_idr_per_1m: 1_625_000_000,
            price_out_micro_idr_per_1m: 3_000_000_000,
            price_cached_micro_idr_per_1m: 47_500_000,
            price_cache_write_micro_idr_per_1m: null,
            price_tiers: [],
            pricing_lines: [
              {
                billable: "input",
                micro_idr: 1_625_000_000,
                original_micro_idr: 3_250_000_000,
              },
              {
                billable: "output",
                micro_idr: 3_000_000_000,
                original_micro_idr: 6_000_000_000,
              },
            ],
            promo: {
              percent_off: 50,
              original: {
                price_in_micro_idr_per_1m: 3_250_000_000,
                price_out_micro_idr_per_1m: 6_000_000_000,
                price_cached_micro_idr_per_1m: 95_000_000,
                price_cache_write_micro_idr_per_1m: null,
              },
            },
            promo_teaser: null,
          },
        ],
      },
    );
    const model = catalog.models[0];
    expect(model?.pricing).toEqual({
      inputPerM: 1_625,
      outputPerM: 3_000,
      cacheReadPerM: 47.5,
    });
    expect(model?.originalPricing).toEqual({
      inputPerM: 3_250,
      outputPerM: 6_000,
      cacheReadPerM: 95,
    });
    expect(model?.discountPct).toBe(50);
    expect(model?.promoTeaser).toBe("-50%");
  });

  test("reads percent_off when the promo has no original prices", () => {
    const catalog = parseCatalog(
      { data: [{ id: "m5", name: "M5", owned_by: "acme", endpoints: ["chat"] }] },
      {
        items: [
          {
            model: "m5",
            price_in_micro_idr_per_1m: 1_000_000_000,
            price_out_micro_idr_per_1m: 2_000_000_000,
            price_tiers: [],
            promo: { percent_off: 30 },
          },
        ],
      },
    );
    expect(catalog.models[0]?.discountPct).toBe(30);
    expect(catalog.models[0]?.originalPricing).toBeUndefined();
  });

  test("missing pricing falls back to model pricing and zero rate", () => {
    const catalog = parseCatalog(
      {
        data: [
          {
            id: "m2",
            name: "M2",
            owned_by: "acme",
            endpoints: ["chat"],
            pricing: { input: 3_000_000_000, output: 6_000_000_000, free: false },
          },
        ],
      },
      {},
    );
    expect(catalog.models[0]?.pricing.inputPerM).toBeCloseTo(3_000);
    expect(catalog.usdIdrRate).toBe(0);
  });
});
