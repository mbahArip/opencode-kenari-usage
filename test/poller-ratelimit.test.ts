import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { createPoller } from "../lib/poller.js";
import { resetRateLimit } from "../lib/ratelimit.js";
import { DEFAULT_SETTINGS } from "../types/config.js";

const originalFetch = globalThis.fetch;
const NOW = Date.parse("2026-11-24T10:30:00Z");
const MINUTE_MS = 60_000;

async function flushMicrotasks(rounds = 30): Promise<void> {
  for (let index = 0; index < rounds; index += 1) await Promise.resolve();
}

describe("poller rate budget", () => {
  beforeEach(() => {
    resetRateLimit();
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
    globalThis.fetch = originalFetch;
    resetRateLimit();
  });

  test("15s refresh with event triggers stays under Kenari's 60 req/min budget", async () => {
    const callTimes: number[] = [];
    let rejected429 = 0;
    const fake = Object.assign(
      async (_input: RequestInfo | URL): Promise<Response> => {
        const at = Date.now();
        callTimes.push(at);
        const inWindow = callTimes.filter((time) => time > at - MINUTE_MS).length;
        if (inWindow > 60) {
          rejected429 += 1;
          return new Response("{}", { status: 429, headers: { "retry-after": "1" } });
        }
        return new Response("{}", { status: 200 });
      },
      { preconnect: originalFetch.preconnect },
    );
    globalThis.fetch = fake;

    const settings = { ...DEFAULT_SETTINGS, apiKey: "kn-test", refreshSeconds: 15 };
    const poller = createPoller({
      getSettings: () => settings,
      onChanged: () => {},
      listSessions: async () => [],
      jitter: () => 0,
    });

    // Simulate a busy minute: session events keep calling triggerQuota while
    // the poller ticks every second and a manual refresh fires at the end.
    for (let step = 0; step < 60; step += 1) {
      poller.triggerQuota();
      jest.advanceTimersByTime(1_000);
      await flushMicrotasks();
    }

    const refreshDone = poller.refreshNow();
    for (let step = 0; step < 15; step += 1) {
      jest.advanceTimersByTime(1_000);
      await flushMicrotasks();
    }
    await refreshDone;
    await flushMicrotasks();

    poller.stop();

    expect(rejected429).toBe(0);
    expect(callTimes.length).toBeLessThan(50);
    expect(callTimes.length).toBeGreaterThan(0);
  });
});
