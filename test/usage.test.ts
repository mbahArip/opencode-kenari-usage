import { describe, expect, test } from "bun:test";
import type { SessionInfo } from "@opencode/client";
import { addSession, listAllSessions, modelKey, summarize } from "../lib/usage.js";

function session(created: number, overrides = {}) {
  return {
    model: { providerID: "kenari", id: "m1" },
    cost: 1,
    tokens: { input: 10, output: 5, reasoning: 2, cache: { read: 0, write: 0 } },
    time: { created },
    ...overrides,
  };
}

describe("modelKey", () => {
  test("provider/model", () => {
    expect(modelKey({ model: { providerID: "a", id: "b" } })).toBe("a/b");
  });
  test("missing falls back", () => {
    expect(modelKey({})).toBe("unknown/unknown");
  });
});

describe("summarize", () => {
  const now = new Date(2026, 10, 24, 12, 0, 0).getTime();
  test("buckets by recency", () => {
    const summary = summarize(
      [
        session(now - 3_600_000),
        session(now - 3 * 86_400_000),
        session(now - 20 * 86_400_000),
        session(now - 60 * 86_400_000),
      ],
      now,
    );
    expect(summary.today.sessions).toBe(1);
    expect(summary.last24h.sessions).toBe(1);
    expect(summary.last7d.sessions).toBe(2);
    expect(summary.last30d.sessions).toBe(3);
    expect(summary.today.cost).toBe(1);
    expect(summary.today.tokens).toBe(17);
    expect(summary.today.byModel["kenari/m1"]?.sessions).toBe(1);
  });
  test("future sessions skipped", () => {
    const summary = summarize([session(now + 60_000)], now);
    expect(summary.last24h.sessions).toBe(0);
    expect(summary.last30d.sessions).toBe(0);
  });
});

describe("listAllSessions", () => {
  test("follows cursor", async () => {
    let calls = 0;
    const pages: Array<{ data: Array<SessionInfo>; cursor: { next: string | null } }> = [
      { data: [{ id: "a" } as SessionInfo], cursor: { next: "a" } },
      { data: [{ id: "b" } as SessionInfo], cursor: { next: null } },
    ];
    const client = {
      async list(_input: { limit?: number; cursor?: string }) {
        const page = pages[calls];
        calls += 1;
        if (!page) throw new Error("no page");
        return page;
      },
    };
    const all = await listAllSessions(client);
    expect(all.map((session) => session.id)).toEqual(["a", "b"]);
    expect(calls).toBe(2);
  });
});

describe("addSession", () => {
  test("null-safe", () => {
    const slice = {
      sessions: 0,
      cost: 0,
      tokens: 0,
      input: 0,
      output: 0,
      reasoning: 0,
      cache: 0,
      byModel: {},
    };
    addSession(slice, {});
    expect(slice.sessions).toBe(1);
    expect(slice.cost).toBe(0);
  });
  test("accumulates slice totals", () => {
    const slice = {
      sessions: 0,
      cost: 0,
      tokens: 0,
      input: 0,
      output: 0,
      reasoning: 0,
      cache: 0,
      byModel: {},
    };
    addSession(slice, {
      model: { providerID: "kenari", id: "m1" },
      cost: 1,
      tokens: { input: 10, output: 5, reasoning: 2, cache: { read: 1, write: 2 } },
      time: { created: 1 },
    });
    expect(slice.input).toBe(10);
    expect(slice.output).toBe(5);
    expect(slice.reasoning).toBe(2);
    expect(slice.cache).toBe(3);
  });
  test("splits input/output/cache", () => {
    const slice: {
      sessions: number;
      cost: number;
      tokens: number;
      input: number;
      output: number;
      reasoning: number;
      cache: number;
      byModel: Record<
        string,
        {
          cost: number;
          tokens: number;
          input: number;
          output: number;
          reasoning: number;
          cache: number;
          sessions: number;
        }
      >;
    } = {
      sessions: 0,
      cost: 0,
      tokens: 0,
      input: 0,
      output: 0,
      reasoning: 0,
      cache: 0,
      byModel: {},
    };
    addSession(slice, {
      model: { providerID: "kenari", id: "m1" },
      cost: 2,
      tokens: { input: 10, output: 5, reasoning: 1, cache: { read: 3, write: 4 } },
      time: { created: 1 },
    });
    const entry = slice.byModel["kenari/m1"];
    expect(entry?.input).toBe(10);
    expect(entry?.output).toBe(5);
    expect(entry?.reasoning).toBe(1);
    expect(entry?.cache).toBe(7);
  });
});
