import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { configureRateLimit, resetRateLimit, scheduleRequest } from "../lib/ratelimit.js";

function response(status = 200): Response {
  return new Response(null, { status });
}

describe("rate limit scheduler", () => {
  beforeEach(() => {
    resetRateLimit();
    configureRateLimit({
      minIntervalMs: 0,
      maxInWindow: Number.POSITIVE_INFINITY,
      defaultRetryAfterMs: 0,
    });
  });

  afterEach(() => {
    resetRateLimit();
  });

  test("runs one request at a time and serves high priority first", async () => {
    const order: Array<string> = [];
    let releaseFirst: (() => void) | undefined;
    const firstBlocked = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = scheduleRequest("high", async () => {
      order.push("first-high");
      await firstBlocked;
      return response();
    });
    const low = scheduleRequest("low", async () => {
      order.push("low");
      return response();
    });
    const high = scheduleRequest("high", async () => {
      order.push("high");
      return response();
    });

    // Only the first request is in flight while it is blocked.
    expect(order).toEqual(["first-high"]);

    releaseFirst?.();
    await Promise.all([first, low, high]);
    expect(order).toEqual(["first-high", "high", "low"]);
  });

  test("a 429 response parks the queue for the remaining requests", async () => {
    configureRateLimit({ defaultRetryAfterMs: 0 });
    const started: Array<string> = [];
    const limited = await scheduleRequest("high", async () => {
      started.push("limited");
      return new Response(null, { status: 429 });
    });
    expect(limited.status).toBe(429);

    await scheduleRequest("low", async () => {
      started.push("after");
      return response();
    });
    expect(started).toEqual(["limited", "after"]);
  });
});
