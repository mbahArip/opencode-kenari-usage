import { describe, expect, test } from "bun:test";
import { resolvePill, resolveStats } from "../lib/kenari.js";

const quotas = [
  {
    id: "kenari:Weekly:week:local",
    key: "week",
    section: "Weekly",
    account: undefined,
    title: "Weekly · week",
    used: 137000,
    limit: 300000,
    remaining: 163000,
    percent: 0.456,
    resetAt: "2026-11-24T20:38:29Z",
    currency: "IDR",
    display: "Rp 137.000",
  },
  {
    id: "kenari:Monthly:month:local",
    key: "month",
    section: "Monthly",
    account: undefined,
    title: "Monthly · month",
    used: 137000,
    limit: 1200000,
    remaining: 1063000,
    percent: 0.114,
    resetAt: "2026-12-17T20:38:29Z",
    currency: "IDR",
    display: "Rp 137.000",
  },
];

describe("resolvePill", () => {
  test("matches by key, worst percent wins", () => {
    const chips = resolvePill(
      [
        { match: "week", label: "W" },
        { match: "month", label: "M" },
      ],
      quotas,
    );
    expect(chips.map((chip) => chip.label)).toEqual(["W", "M"]);
    expect(chips[0]?.percent).toBeCloseTo(0.456);
  });
  test("defaults cover week/month", () => {
    const chips = resolvePill(undefined, quotas);
    expect(chips.length).toBe(2);
  });
  test("unknown match skipped", () => {
    expect(resolvePill([{ match: "year", label: "Y" }], quotas)).toEqual([]);
  });
});

describe("resolveStats", () => {
  test("section reference resolves", () => {
    const stats = resolveStats(["Monthly"], quotas);
    expect(stats.length).toBe(1);
    expect(stats[0]?.display).toBe("Rp 137.000");
    expect(stats[0]?.label).toBe("Monthly");
  });
  test("empty refs return none", () => {
    expect(resolveStats(undefined, quotas)).toEqual([]);
    expect(resolveStats([], quotas)).toEqual([]);
  });
});
