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
});
