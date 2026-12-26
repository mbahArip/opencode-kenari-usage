import { describe, expect, spyOn, test } from "bun:test";
import { applySettingsPatch, parseSettings, publicSettings } from "../lib/config.js";
import { DEFAULT_SETTINGS } from "../types/config.js";

describe("settings", () => {
  test("parses absent data into defaults", () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  test("empty apiKey keeps the existing key, clearApiKey clears it", () => {
    const base = { ...DEFAULT_SETTINGS, apiKey: "kn-secret" };
    expect(applySettingsPatch(base, { apiKey: "   " }).apiKey).toBe("kn-secret");
    expect(applySettingsPatch(base, { apiKey: " kn-new " }).apiKey).toBe("kn-new");
    expect(applySettingsPatch(base, { clearApiKey: true }).apiKey).toBe("");
  });

  test("clamps refresh seconds", () => {
    const base = { ...DEFAULT_SETTINGS };
    expect(applySettingsPatch(base, { refreshSeconds: 1 }).refreshSeconds).toBe(15);
    expect(applySettingsPatch(base, { refreshSeconds: 9999 }).refreshSeconds).toBe(300);
    expect(applySettingsPatch(base, { refreshSeconds: 47.6 }).refreshSeconds).toBe(48);
  });

  test("updates the pill indicator style and direction", () => {
    expect(applySettingsPatch({ ...DEFAULT_SETTINGS }, { indicator: "bar" }).indicator).toBe("bar");
    expect(applySettingsPatch({ ...DEFAULT_SETTINGS }, {}).indicator).toBe("ring");
    expect(
      applySettingsPatch({ ...DEFAULT_SETTINGS }, { indicatorDirection: "used" })
        .indicatorDirection,
    ).toBe("used");
    expect(applySettingsPatch({ ...DEFAULT_SETTINGS }, {}).indicatorDirection).toBe("remaining");
    expect(applySettingsPatch({ ...DEFAULT_SETTINGS }, { pacePrecision: 1 }).pacePrecision).toBe(1);
    expect(applySettingsPatch({ ...DEFAULT_SETTINGS }, {}).pacePrecision).toBe(2);
  });

  test("retired indicator values fall back without dropping the API key", () => {
    const parsed = parseSettings({
      apiKey: "kn-keep-me",
      indicator: "gauge",
    });
    expect(parsed.apiKey).toBe("kn-keep-me");
    expect(parsed.indicator).toBe("ring");
    expect(parsed.indicatorDirection).toBe("remaining");
  });

  test("public settings never expose the raw key", () => {
    const publicView = publicSettings({ ...DEFAULT_SETTINGS, apiKey: "kn-abcdefgh1234" });
    expect(publicView.hasApiKey).toBe(true);
    expect(publicView.apiKeyPreview).toBe("kn-…1234");
    expect(JSON.stringify(publicView)).not.toContain("abcdefgh");
  });

  test("invalid stored settings fall back to defaults", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const parsed = parseSettings({ language: "fr", refreshSeconds: "soon" });
      expect(parsed).toEqual(DEFAULT_SETTINGS);
    } finally {
      warn.mockRestore();
    }
  });

  test("parses view defaults with rows as the catalog default", () => {
    expect(DEFAULT_SETTINGS.defaultCatalogView).toBe("rows");
    expect(DEFAULT_SETTINGS.defaultPanelMetric).toBe("requests");
    expect(DEFAULT_SETTINGS.defaultPanelRange).toBe("7d");
    expect(DEFAULT_SETTINGS.defaultPopoverRange).toBe("24h");
    expect(DEFAULT_SETTINGS.defaultPanelTab).toBe("usage");

    const tuned = applySettingsPatch(DEFAULT_SETTINGS, {
      defaultCatalogView: "table",
      defaultPanelMetric: "cost",
      defaultPanelRange: "30d",
      defaultPopoverRange: "7d",
      defaultPanelTab: "models",
    });
    expect(tuned.defaultCatalogView).toBe("table");
    expect(tuned.defaultPanelMetric).toBe("cost");
    expect(tuned.defaultPanelRange).toBe("30d");
    expect(tuned.defaultPopoverRange).toBe("7d");
    expect(tuned.defaultPanelTab).toBe("models");

    const parsed = parseSettings({
      apiKey: "kn-keep-me",
      defaultCatalogView: "grid",
      defaultPanelMetric: "tokens",
      defaultPanelRange: "24h",
      defaultPopoverRange: "1y",
      defaultPanelTab: "catalog",
    });
    expect(parsed.apiKey).toBe("kn-keep-me");
    expect(parsed.defaultCatalogView).toBe("rows");
    expect(parsed.defaultPanelMetric).toBe("requests");
    expect(parsed.defaultPanelRange).toBe("7d");
    expect(parsed.defaultPopoverRange).toBe("24h");
    expect(parsed.defaultPanelTab).toBe("usage");
  });

  test("public settings carry the view defaults", () => {
    const publicView = publicSettings({
      ...DEFAULT_SETTINGS,
      defaultCatalogView: "table",
      defaultPanelTab: "models",
    });
    expect(publicView.defaultCatalogView).toBe("table");
    expect(publicView.defaultPanelTab).toBe("models");
  });
});
