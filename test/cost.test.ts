import { describe, expect, test } from "bun:test";
import { estimateModelRp, modelCostRp } from "../gui/components/cost.js";
import type { CatalogModel, ModelPoint, UsageModel } from "../gui/components/types.js";

const catalogModel: CatalogModel = {
  rank: 1,
  id: "deepseek-v4-pro",
  name: "DeepSeek V4 Pro",
  provider: "deepseek",
  free: false,
  subscriberOnly: false,
  included: false,
  inputModalities: ["text"],
  outputModalities: ["text"],
  reasoning: true,
  reasoningOptions: [],
  toolCall: true,
  pricing: { inputPerM: 12_500, outputPerM: 37_500, cacheReadPerM: 375 },
};

const point: ModelPoint = {
  cost: 0,
  tokens: 2_000_000,
  input: 1_000_000,
  output: 1_000_000,
  reasoning: 0,
  cache: 2_000_000,
  sessions: 1,
};

const kenariModel: UsageModel = {
  model: "deepseek-v4-pro",
  requests: 10,
  input: 1_000_000,
  tokens: 2_000_000,
  cached: 2_000_000,
  costRp: 0,
  catalogRp: 123_456,
};

describe("cost estimation", () => {
  test("estimates Rupiah from catalog pricing", () => {
    // 1M input * 12_500 + 1M output * 37_500 + 2M cache * 375 = 50_750
    expect(estimateModelRp(point, catalogModel)).toBeCloseTo(50_750);
  });

  test("missing catalog model estimates zero", () => {
    expect(estimateModelRp(point, undefined)).toBe(0);
  });

  test("missing cache price only counts input and output", () => {
    const noCache: CatalogModel = {
      ...catalogModel,
      pricing: { inputPerM: 12_500, outputPerM: 37_500 },
    };
    expect(estimateModelRp(point, noCache)).toBeCloseTo(50_000);
  });

  test("Kenari catalogRp always wins", () => {
    expect(modelCostRp(point, kenariModel, catalogModel)).toBe(123_456);
  });

  test("falls back to catalog estimate when Kenari has no row", () => {
    expect(modelCostRp(point, undefined, catalogModel)).toBeCloseTo(50_750);
  });

  test("returns undefined when there is no Kenari row and no pricing", () => {
    expect(modelCostRp(point, undefined, undefined)).toBeUndefined();
  });
});
