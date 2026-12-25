import { describe, expect, test } from "bun:test";
import {
  EMPTY_NOTICES,
  markNoticesSeen,
  parseNotices,
  reconcileNotices,
  recordNotice,
} from "../lib/notifications.js";
import type { NoticeState } from "../types/snapshot.js";

const NOW = 1_790_000_000_000;

describe("reconcileNotices", () => {
  test("new errors become active notices", () => {
    const next = reconcileNotices(EMPTY_NOTICES, [["quota", "quota: HTTP 500"]], NOW);
    expect(next.active).toEqual([
      { id: `quota:${NOW}`, key: "quota", message: "quota: HTTP 500", at: NOW },
    ]);
    expect(next.history).toEqual([]);
  });

  test("unchanged state returns the same reference", () => {
    const first = reconcileNotices(EMPTY_NOTICES, [["quota", "quota: HTTP 500"]], NOW);
    const again = reconcileNotices(first, [["quota", "quota: HTTP 500"]], NOW + 1_000);
    expect(again).toBe(first);
  });

  test("a changed message updates the active notice in place", () => {
    const first = reconcileNotices(EMPTY_NOTICES, [["quota", "quota: HTTP 500"]], NOW);
    const next = reconcileNotices(first, [["quota", "quota: HTTP 503"]], NOW + 1_000);
    expect(next.active).toHaveLength(1);
    expect(next.active[0]?.message).toBe("quota: HTTP 503");
    expect(next.active[0]?.at).toBe(NOW);
  });

  test("cleared errors move to history with a resolved time", () => {
    const active = reconcileNotices(EMPTY_NOTICES, [["quota", "quota: HTTP 500"]], NOW);
    const resolved = reconcileNotices(active, [], NOW + 30_000);
    expect(resolved.active).toEqual([]);
    expect(resolved.history).toHaveLength(1);
    expect(resolved.history[0]).toMatchObject({
      key: "quota",
      message: "quota: HTTP 500",
      at: NOW,
      resolvedAt: NOW + 30_000,
    });
  });

  test("history keeps newest resolved first and prunes entries older than 7 days", () => {
    const active = reconcileNotices(EMPTY_NOTICES, [["quota", "quota: HTTP 500"]], NOW);
    const resolved = reconcileNotices(active, [], NOW + 1_000);
    const later = reconcileNotices(resolved, [], NOW + 8 * 86_400_000);
    expect(later.history).toEqual([]);
  });

  test("history is capped at 50 entries", () => {
    let state: NoticeState = EMPTY_NOTICES;
    for (let index = 0; index < 60; index += 1) {
      const at = NOW + index * 1_000;
      const active = reconcileNotices(state, [["quota", `err-${index}`]], at);
      state = reconcileNotices(active, [], at + 500);
    }
    expect(state.history).toHaveLength(50);
    expect(state.history[0]?.message).toBe("err-59");
  });
});

describe("recordNotice", () => {
  test("adds a history-only notice", () => {
    const next = recordNotice(EMPTY_NOTICES, "updateModels", "Could not update models: boom", NOW);
    expect(next.active).toEqual([]);
    expect(next.history[0]).toMatchObject({
      key: "updateModels",
      message: "Could not update models: boom",
      at: NOW,
      resolvedAt: NOW,
    });
  });
});

describe("markNoticesSeen", () => {
  test("advances lastSeenAt once and keeps it monotonic", () => {
    const seen = markNoticesSeen(EMPTY_NOTICES, NOW);
    expect(seen.lastSeenAt).toBe(NOW);
    expect(markNoticesSeen(seen, NOW - 10)).toBe(seen);
  });
});

describe("parseNotices", () => {
  test("tolerates missing or malformed stored state", () => {
    expect(parseNotices(undefined)).toEqual(EMPTY_NOTICES);
    expect(parseNotices("nope")).toEqual(EMPTY_NOTICES);
    expect(parseNotices({ active: [{ bad: true }], history: [], lastSeenAt: 5 })).toEqual({
      active: [],
      history: [],
      lastSeenAt: 5,
    });
  });

  test("round-trips a valid state", () => {
    const state: NoticeState = {
      active: [{ id: "a:1", key: "a", message: "hi", at: 1 }],
      history: [{ id: "b:2", key: "b", message: "bye", at: 2, resolvedAt: 3 }],
      lastSeenAt: 4,
    };
    expect(parseNotices(state)).toEqual(state);
  });

  test("drops legacy rate-limit notices from both lists", () => {
    const parsed = parseNotices({
      active: [
        { id: "ratelimit:usage:1", key: "ratelimit:usage", message: "Usage rate limited", at: 1 },
        { id: "quota:2", key: "quota", message: "Quota: HTTP 500", at: 2 },
      ],
      history: [
        {
          id: "ratelimit:log:3",
          key: "ratelimit:log",
          message: "Log rate limited",
          at: 3,
          resolvedAt: 4,
        },
      ],
      lastSeenAt: 5,
    });
    expect(parsed.active.map((notice) => notice.key)).toEqual(["quota"]);
    expect(parsed.history).toEqual([]);
    expect(parsed.lastSeenAt).toBe(5);
  });
});
