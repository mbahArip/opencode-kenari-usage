import { describe, expect, test } from "bun:test";
import {
  colorForModel,
  formatTokens,
  pillLabel,
  pillTone,
  providerDisplayName,
  resetLabel,
  resetRelative,
  resetShort,
  sharePercent,
  sliceTotals,
  splitModelKey,
  todaySpendLabel,
  updatedAgo,
  worstTone,
} from "../lib/view.js";

describe("worstTone", () => {
  test("thresholds", () => {
    expect(worstTone(undefined)).toBeUndefined();
    expect(worstTone(0.5)).toBe("success");
    expect(worstTone(0.8)).toBe("warning");
    expect(worstTone(1)).toBe("danger");
  });
});

describe("resetLabel", () => {
  test("days/hours/minutes", () => {
    const now = Date.parse("2026-11-24T00:00:00Z");
    expect(resetLabel("2026-11-27T01:30:00Z", now)).toBe("resets 3d 1h");
    expect(resetLabel("2026-11-24T02:15:00Z", now)).toBe("resets 2h 15m");
    expect(resetLabel("2026-11-24T00:20:00Z", now)).toBe("resets 20m");
    expect(resetLabel("2026-11-23T00:00:00Z", now)).toBeUndefined();
    expect(resetLabel(undefined, now)).toBeUndefined();
  });
});

describe("resetShort", () => {
  test("strips prefix", () => {
    const now = Date.parse("2026-11-24T00:00:00Z");
    expect(resetShort("2026-11-27T01:30:00Z", now)).toBe("3d 1h");
    expect(resetShort(undefined, now)).toBeUndefined();
  });
});

describe("resetRelative", () => {
  test("future and past", () => {
    const now = Date.parse("2026-11-24T00:00:00Z");
    expect(resetRelative("2026-11-27T00:00:00Z", now)).toBe("in 3 days");
    expect(resetRelative("2026-11-23T00:00:00Z", now)).toBe("yesterday");
    expect(resetRelative(undefined, now)).toBeUndefined();
  });
});

describe("pillTone", () => {
  test("danger wins", () => {
    const snapshot = {
      kenari: { quotas: [{ percent: 0.9 }, { percent: 1 }] },
    };
    expect(pillTone(snapshot as never)).toBe("danger");
  });
  test("warning without danger", () => {
    const snapshot = {
      kenari: { quotas: [{ percent: 0.9 }, { percent: 0.1 }] },
    };
    expect(pillTone(snapshot as never)).toBe("warning");
  });
  test("no snapshot", () => {
    expect(pillTone(undefined)).toBeUndefined();
  });
});

describe("formatTokens", () => {
  test("units", () => {
    expect(formatTokens(500)).toBe("500");
    expect(formatTokens(1500)).toBe("1.5k");
    expect(formatTokens(2_500_000)).toBe("2.5M");
  });
});

describe("colorForModel", () => {
  test("longest prefix wins", () => {
    expect(colorForModel("kenari/x", { "kenari/": "#abc" })).toBe("#abc");
    expect(colorForModel("kenari/x", { "kenari/": "#abc", "kenari/x": "#def" })).toBe("#def");
  });
  test("stable hash fallback", () => {
    expect(colorForModel("a/b", {})).toBe(colorForModel("a/b", {}));
  });
});

describe("splitModelKey", () => {
  test("provider/name", () => {
    expect(splitModelKey("kenari/m1")).toEqual({ provider: "kenari", name: "m1" });
    expect(splitModelKey("m1")).toEqual({ provider: "unknown", name: "m1" });
  });
});

describe("pillLabel", () => {
  const kenari = {
    pill: [
      { key: "week", label: "W", percent: 0.456, resetAt: "2026-11-27T01:30:00Z" },
      { key: "month", label: "M", percent: 0.114, resetAt: undefined },
    ],
  };
  const snapshot = {};
  test("compact chips", () => {
    const now = Date.parse("2026-11-24T00:00:00Z");
    const label = pillLabel(undefined, undefined);
    expect(label.text).toBe("");
    const filled = pillLabel(snapshot as never, kenari as never, now);
    expect(filled.text).toContain("Kenari ・ W46% - ");
    expect(filled.text).toContain("・ M11%");
    expect(filled.title).toContain("week: 46%");
  });
});

describe("todaySpendLabel", () => {
  test("empty without snapshot", () => {
    expect(todaySpendLabel(undefined)).toBe("");
  });
});

describe("updatedAgo", () => {
  test("buckets", () => {
    const now = Date.parse("2026-11-24T01:00:00Z");
    expect(updatedAgo(now - 30_000, now)).toBe("updated just now");
    expect(updatedAgo(now - 5 * 60_000, now)).toBe("updated 5m ago");
    expect(updatedAgo(undefined, now)).toBe("");
  });
});

describe("providerDisplayName", () => {
  test("exact then case-insensitive then raw", () => {
    expect(providerDisplayName("kenari", { kenari: "Kenari" })).toBe("Kenari");
    expect(providerDisplayName("Kenari", { kenari: "Kenari" })).toBe("Kenari");
    expect(providerDisplayName("other", { kenari: "Kenari" })).toBe("other");
  });
});

describe("sharePercent", () => {
  test("clamps", () => {
    expect(sharePercent(50, 200)).toBe(25);
    expect(sharePercent(5, 0)).toBe(0);
    expect(sharePercent(300, 100)).toBe(100);
  });
});

describe("sliceTotals", () => {
  test("cache share", () => {
    const slice = {
      sessions: 1,
      cost: 1,
      tokens: 100,
      input: 60,
      output: 30,
      reasoning: 10,
      cache: 50,
      byModel: {},
    };
    const totals = sliceTotals(slice as never);
    expect(totals.cacheShare).toBe(50);
    expect(totals.input).toBe(60);
  });
});
