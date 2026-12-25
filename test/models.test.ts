import { describe, expect, test } from "bun:test";
import { buildProvider } from "../lib/models.js";
import type { CatalogData } from "../types/snapshot.js";

const catalog: CatalogData = {
  usdIdrRate: 18_000,
  models: [
    {
      rank: 1,
      id: "claude-sonnet-5",
      name: "Claude Sonnet 5",
      provider: "anthropic",
      free: false,
      subscriberOnly: false,
      included: false,
      contextLength: 1_000_000,
      maxOutputTokens: 128_000,
      inputModalities: ["text", "image"],
      outputModalities: ["text"],
      reasoning: true,
      reasoningOptions: ["low", "medium", "high", "xhigh", "max"],
      toolCall: true,
      pricing: { inputPerM: 25_000, outputPerM: 125_000, cacheReadPerM: 10_000 },
    },
    {
      rank: 2,
      id: "glm-4-7-flash:free",
      name: "GLM-4.7-Flash (Free)",
      provider: "z-ai",
      free: true,
      subscriberOnly: false,
      included: true,
      inputModalities: ["text"],
      outputModalities: ["text"],
      reasoning: false,
      reasoningOptions: [],
      toolCall: true,
      pricing: { inputPerM: 1_100, outputPerM: 7_700 },
    },
  ],
};

describe("buildProvider", () => {
  test("builds an enabled openai-compatible Kenari provider", () => {
    const { info } = buildProvider(catalog, "kn-test");
    expect(String(info.id)).toBe("kenari");
    expect(info.name).toBe("Kenari");
    expect(info.activation).toBe("enabled");
    expect(info.package).toBe("@opencode/ai/providers/openai-compatible");
    expect(info.settings).toMatchObject({
      baseURL: "https://kenari.id/v1",
      apiKey: "kn-test",
    });
  });

  test("maps models, USD cost and free pricing", () => {
    const { models } = buildProvider(catalog, "kn-test");
    expect(models.map((model) => String(model.id))).toEqual([
      "claude-sonnet-5",
      "glm-4-7-flash:free",
    ]);
    const paid = models[0];
    expect(paid?.name).toBe("Claude Sonnet 5");
    expect(paid?.limit).toEqual({ context: 1_000_000, output: 128_000 });
    expect(paid?.capabilities.tools).toBe(true);
    expect(paid?.capabilities.input).toEqual(["text", "image"]);
    expect(Number(paid?.cost[0]?.input)).toBeCloseTo(25_000 / 18_000);
    expect(Number(paid?.cost[0]?.output)).toBeCloseTo(125_000 / 18_000);
    expect(paid?.enabled).toBe(true);

    const free = models[1];
    expect(Number(free?.cost[0]?.input)).toBe(0);
    expect(Number(free?.cost[0]?.output)).toBe(0);
    expect(free?.variants).toEqual([]);
  });

  test("maps reasoning options to one variant per level", () => {
    const { models } = buildProvider(catalog, "kn-test");
    const paid = models[0];
    expect(paid?.variants.map((variant) => String(variant.id))).toEqual([
      "low",
      "medium",
      "high",
      "xhigh",
      "max",
    ]);
    expect(paid?.variants[0]?.settings).toEqual({ reasoningEffort: "low" });
    expect(paid?.variants.at(-1)?.settings).toEqual({ reasoningEffort: "max" });
  });

  test("a reasoning model with no listed levels keeps no variants", () => {
    const paid = catalog.models[0];
    if (!paid) throw new Error("fixture is missing the paid model");
    const { models } = buildProvider(
      { usdIdrRate: 18_000, models: [{ ...paid, reasoningOptions: [] }] },
      "kn-test",
    );
    expect(models[0]?.variants).toEqual([]);
  });

  test("omits apiKey when the user has not set one", () => {
    const { info } = buildProvider(catalog, "");
    expect(info.settings?.apiKey).toBeUndefined();
  });
});
