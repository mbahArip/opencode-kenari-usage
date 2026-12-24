// Shared Kenari request scheduler: one queue, priority tiers and a global
// Retry-After lock so no two tiers burst past the shared rate budget.
export type RequestPriority = "high" | "low";

export interface RateLimitConfig {
  readonly minIntervalMs: number;
  readonly windowMs: number;
  readonly maxInWindow: number;
  readonly defaultRetryAfterMs: number;
}

const DEFAULT_CONFIG: RateLimitConfig = {
  // ~55 req/min spaced out, with a 50 req/min sliding window guard band under
  // Kenari's 60 req/min budget.
  minIntervalMs: 1_100,
  windowMs: 60_000,
  maxInWindow: 50,
  defaultRetryAfterMs: 30_000,
};

interface PendingTask {
  readonly signal: AbortSignal | undefined;
  readonly run: () => Promise<Response>;
  readonly resolve: (value: Response) => void;
  readonly reject: (reason: unknown) => void;
}

let config: RateLimitConfig = DEFAULT_CONFIG;
let lastRequestAt = 0;
let blockedUntil = 0;
let recent: number[] = [];
let pumping = false;
const highQueue: PendingTask[] = [];
const lowQueue: PendingTask[] = [];

export function configureRateLimit(patch: Partial<RateLimitConfig>): void {
  config = { ...config, ...patch };
}

export function resetRateLimit(): void {
  config = DEFAULT_CONFIG;
  lastRequestAt = 0;
  blockedUntil = 0;
  recent = [];
}

function status429RetryAfterMs(headers: Headers): number | undefined {
  const raw = headers.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0) return undefined;
  return seconds * 1000;
}

function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error("Request aborted");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nextReadyAt(now: number): number {
  let readyAt = Math.max(blockedUntil, lastRequestAt + config.minIntervalMs);
  if (Number.isFinite(config.maxInWindow)) {
    const cutoff = now - config.windowMs;
    recent = recent.filter((at) => at > cutoff);
    if (recent.length >= config.maxInWindow) {
      const oldest = recent[0];
      if (oldest !== undefined) readyAt = Math.max(readyAt, oldest + config.windowMs);
    }
  }
  return readyAt;
}

async function pump(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      const task = highQueue[0] ?? lowQueue[0];
      if (!task) return;
      const now = Date.now();
      const readyAt = nextReadyAt(now);
      if (readyAt > now) {
        await sleep(readyAt - now);
        continue;
      }
      if (task === highQueue[0]) highQueue.shift();
      else lowQueue.shift();
      if (task.signal?.aborted) {
        task.reject(abortReason(task.signal));
        continue;
      }
      lastRequestAt = Date.now();
      recent.push(lastRequestAt);
      try {
        const res = await task.run();
        if (res.status === 429) {
          const retryAfter = status429RetryAfterMs(res.headers) ?? config.defaultRetryAfterMs;
          blockedUntil = Math.max(blockedUntil, Date.now() + retryAfter);
        }
        task.resolve(res);
      } catch (err) {
        task.reject(err);
      }
    }
  } finally {
    pumping = false;
    if (highQueue.length > 0 || lowQueue.length > 0) void pump();
  }
}

/** Queues a request; high-priority tasks always go before low-priority ones. */
export function scheduleRequest(
  priority: RequestPriority,
  run: () => Promise<Response>,
  signal?: AbortSignal,
): Promise<Response> {
  if (signal?.aborted) return Promise.reject(abortReason(signal));
  return new Promise<Response>((resolve, reject) => {
    const task: PendingTask = { signal, run, resolve, reject };
    if (priority === "high") highQueue.push(task);
    else lowQueue.push(task);
    void pump();
  });
}
