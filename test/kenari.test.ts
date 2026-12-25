import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { fetchDailySeries, fetchKenari } from "../lib/kenari.js";
import { configureRateLimit, resetRateLimit } from "../lib/ratelimit.js";

const originalFetch = globalThis.fetch;
const NOW = Date.parse("2026-11-24T10:30:00Z");

let clock: ReturnType<typeof spyOn<typeof Date, "now">>;

beforeEach(() => {
  resetRateLimit();
  configureRateLimit({
    minIntervalMs: 0,
    maxInWindow: Number.POSITIVE_INFINITY,
    defaultRetryAfterMs: 0,
  });
  clock = spyOn(Date, "now").mockReturnValue(NOW);
});

afterEach(() => {
  clock.mockRestore();
  globalThis.fetch = originalFetch;
  resetRateLimit();
});

type Route = { readonly status?: number; readonly body?: unknown };

function stubFetch(route: (url: URL) => Route): void {
  const fake = Object.assign(
    async (input: RequestInfo | URL): Promise<Response> => {
      const url = new URL(
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url,
      );
      const { status = 200, body } = route(url);
      return new Response(body === undefined ? null : JSON.stringify(body), { status });
    },
    { preconnect: originalFetch.preconnect },
  );
  globalThis.fetch = fake;
}

const quotaBody = {
  plan: {
    name: "Indie",
    windows: {
      week: {
        budget_rp: 75_000,
        used_rp: 34_000,
        remaining_rp: 41_000,
        used_frac: 0.4533,
        resets_at: "2026-12-01T00:00:00Z",
      },
      month: {
        budget_rp: 300_000,
        used_rp: 120_000,
        remaining_rp: 180_000,
        used_frac: 0.4,
        resets_at: "2026-12-20T00:00:00Z",
      },
    },
    weekly_reset: { available: true, refill_rp: 12_000, reason: null },
  },
  coupon: null,
  alert_pct: 80,
};

const balanceBody = {
  object: "account.balance",
  balance_micro_idr: 25_000_000_000,
  reserved_micro_idr: 1_500_000,
  available_micro_idr: 24_998_500_000,
  currency: "IDR",
};

const modelsBody = {
  object: "list",
  data: [
    { id: "muse-spark", object: "model", owned_by: "kenari", name: "Muse Spark" },
    { id: "muse-spark-1-3-contributor", object: "model", owned_by: "kenari" },
  ],
};

function usageBody(range: string): unknown {
  const data =
    range === "today"
      ? [
          {
            model: "kenari/muse-spark",
            billing_kind: "plan",
            requests: 1,
            prompt_tokens: 10,
            completion_tokens: 5,
            cached_prompt_tokens: 0,
            cache_write_prompt_tokens: 0,
            cost_micro_idr: 0,
            catalog_micro_idr: 0,
          },
        ]
      : [
          {
            model: "kenari/muse-spark",
            billing_kind: "plan",
            requests: 10,
            prompt_tokens: 1000,
            completion_tokens: 500,
            cached_prompt_tokens: 400,
            cache_write_prompt_tokens: 0,
            cost_micro_idr: 0,
            catalog_micro_idr: 2_000_000,
          },
          {
            model: "kenari/muse-spark",
            billing_kind: "payg",
            requests: 2,
            prompt_tokens: 200,
            completion_tokens: 100,
            cached_prompt_tokens: 0,
            cache_write_prompt_tokens: 0,
            cost_micro_idr: 1_500_000,
            catalog_micro_idr: 1_500_000,
          },
          {
            model: "kenari/other",
            billing_kind: "plan",
            requests: 1,
            prompt_tokens: 50,
            completion_tokens: 50,
            cached_prompt_tokens: 0,
            cache_write_prompt_tokens: 0,
            cost_micro_idr: 0,
            catalog_micro_idr: 100_000,
          },
        ];
  return { object: "usage.summary", start: 0, end: 0, data, total: {} };
}

function dailyBody(days: number): unknown {
  const start = Date.parse("2026-11-24T00:00:00Z") - (days - 1) * 86_400_000;
  return {
    object: "usage.daily",
    start: 0,
    end: 0,
    data: Array.from({ length: days }, (_, index) => ({
      date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
      requests: index,
      cost_micro_idr: index * 1_000_000,
    })),
  };
}

const logBody = {
  object: "list",
  data: [
    {
      created_at: Math.floor((NOW - 5 * 60_000) / 1000),
      model: "muse-spark",
      cost_micro_idr: 128_000_000,
    },
    {
      created_at: Math.floor((NOW - 90 * 60_000) / 1000),
      model: "muse-spark",
      cost_micro_idr: 0,
    },
    {
      created_at: Math.floor(Date.parse("2026-11-23T12:00:00Z") / 1000),
      model: "muse-spark",
      cost_micro_idr: 0,
    },
  ],
  page: 0,
  limit: 200,
  has_more: false,
  total: 3,
};

function defaultRoute(url: URL): Route {
  if (url.pathname.endsWith("/account/quota")) return { body: quotaBody };
  if (url.pathname.endsWith("/account/balance")) return { body: balanceBody };
  if (url.pathname.endsWith("/usage/daily")) {
    return { body: dailyBody(url.searchParams.get("range") === "30d" ? 30 : 7) };
  }
  if (url.pathname.endsWith("/usage/log")) return { body: logBody };
  if (url.pathname.endsWith("/models")) return { body: modelsBody };
  if (url.pathname.endsWith("/usage")) {
    if (!url.searchParams.has("start")) {
      return { body: usageBody(url.searchParams.get("range") ?? "") };
    }
    const start = Number(url.searchParams.get("start"));
    const dayIndex = Math.round((start * 1000 - Date.parse("2026-11-18T00:00:00Z")) / 86_400_000);
    return {
      body: {
        object: "usage.summary",
        start,
        end: Number(url.searchParams.get("end")),
        data: [
          {
            model: "kenari/muse-spark",
            billing_kind: "plan",
            requests: 1,
            prompt_tokens: 10,
            completion_tokens: 5,
            cached_prompt_tokens: 0,
            cache_write_prompt_tokens: 0,
            cost_micro_idr: 0,
            catalog_micro_idr: (dayIndex + 1) * 1_000_000,
          },
        ],
        total: {},
      },
    };
  }
  return { status: 404 };
}

describe("fetchKenari", () => {
  test("maps quota, balance and per-range usage", async () => {
    stubFetch(defaultRoute);
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.error).toBeUndefined();
    expect(view.plan?.name).toBe("Indie");
    expect(view.plan?.alertPct).toBe(80);
    expect(view.plan?.endsAt).toBe("2026-12-20T00:00:00Z");
    expect(view.plan?.windows.week?.budgetRp).toBe(75_000);
    expect(view.plan?.windows.week?.usedFrac).toBeCloseTo(0.4533);
    expect(view.plan?.windows.week?.remainingRp).toBe(41_000);
    expect(view.plan?.weeklyReset?.available).toBe(true);
    expect(view.plan?.weeklyReset?.refillRp).toBe(12_000);
    expect(view.plan?.weeklyReset?.reason).toBeUndefined();
    expect(view.balance?.balanceRp).toBeCloseTo(25_000);
    expect(view.balance?.availableRp).toBeCloseTo(24_998.5);
    expect(view.balance?.reservedRp).toBeCloseTo(1.5);

    const day = view.usage?.["24h"];
    expect(day?.requests).toBe(13);
    expect(day?.input).toBe(1250);
    expect(day?.tokens).toBe(1900);
    expect(day?.cached).toBe(400);
    expect(day?.costRp).toBeCloseTo(1.5);
    expect(day?.catalogRp).toBeCloseTo(3.6);
    expect(day?.byModel.length).toBe(2);
    expect(day?.byModel[0]?.model).toBe("kenari/muse-spark");
    expect(day?.byModel[0]?.requests).toBe(12);
    expect(day?.byModel[0]?.tokens).toBe(1800);

    expect(view.usage?.today?.requests).toBe(1);
    expect(view.usage?.["7d"]?.requests).toBe(13);
    expect(view.usage?.["30d"]?.requests).toBe(13);
  });

  test("builds hourly series for today and 24h", async () => {
    stubFetch(defaultRoute);
    const view = await fetchKenari({ apiKey: "kn-test" });

    const rolling = view.series?.["24h"] ?? [];
    expect(rolling.length).toBe(24);
    expect(rolling[0]?.label).toBe("11:00");
    expect(rolling[0]?.at).toBe(NOW - 23 * 3_600_000 - (NOW % 3_600_000));
    expect(rolling[1]?.label).toBe("12:00");
    expect(rolling[1]?.requests).toBe(1);
    expect(rolling[rolling.length - 1]?.label).toBe("10:00");
    expect(rolling[rolling.length - 1]?.requests).toBe(1);
    expect(rolling[rolling.length - 1]?.costRp).toBeCloseTo(128);
    expect(rolling[22]?.requests).toBe(1);

    const today = view.series?.today ?? [];
    expect(today.length).toBe(11);
    expect(today[0]?.label).toBe("00:00");
    expect(today[0]?.at).toBe(Date.parse("2026-11-24T00:00:00Z"));
    expect(today[today.length - 1]?.label).toBe("10:00");
    expect(today.reduce((sum, point) => sum + point.requests, 0)).toBe(2);
  });

  test("builds daily series for 7d and 30d", async () => {
    stubFetch(defaultRoute);
    const view = await fetchKenari({ apiKey: "kn-test" });
    const week = view.series?.["7d"] ?? [];
    expect(week.length).toBe(7);
    expect(week[0]?.label).toBe("Nov 18");
    expect(week[0]?.at).toBe(Date.parse("2026-11-18T00:00:00Z"));
    expect(week[6]?.label).toBe("Nov 24");
    expect(week[6]?.at).toBe(Date.parse("2026-11-24T00:00:00Z"));
    expect(week[6]?.requests).toBe(6);
    expect(week[6]?.costRp).toBeCloseTo(6);
    expect(view.series?.["30d"]?.length).toBe(30);
  });

  test("enriches 7d daily buckets with real per-day catalog cost", async () => {
    stubFetch(defaultRoute);
    const week = await fetchDailySeries("kn-test", "7d");
    expect(week.length).toBe(7);
    // Not prorated: day 3 carries 3 requests but day-3 pricing (4 Rp).
    expect(week[3]?.requests).toBe(3);
    expect(week[3]?.catalogRp).toBeCloseTo(4);
    expect(week[6]?.requests).toBe(6);
    expect(week[6]?.catalogRp).toBeCloseTo(7);
  });

  test("leaves 30d daily buckets raw to stay inside the rate budget", async () => {
    let usageCalls = 0;
    stubFetch((url) => {
      if (url.pathname.endsWith("/usage") && url.searchParams.has("start")) usageCalls += 1;
      return defaultRoute(url);
    });
    const month = await fetchDailySeries("kn-test", "30d");
    expect(month.length).toBe(30);
    expect(month.every((point) => (point.catalogRp ?? 0) === 0)).toBe(true);
    expect(usageCalls).toBe(0);
  });

  test("maps model display names", async () => {
    stubFetch(defaultRoute);
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.modelNames?.["muse-spark"]).toBe("Muse Spark");
    expect(view.modelNames?.["muse-spark-1-3-contributor"]).toBe("muse-spark-1-3-contributor");
  });

  test("model names are cached for an hour", async () => {
    let calls = 0;
    stubFetch((url) => {
      if (url.pathname.endsWith("/models")) {
        calls += 1;
        return { body: modelsBody };
      }
      return defaultRoute(url);
    });
    await fetchKenari({ apiKey: "kn-test" });
    const warm = calls;
    await fetchKenari({ apiKey: "kn-test" });
    expect(calls).toBe(warm);
    clock.mockReturnValue(NOW + 2 * 3_600_000);
    await fetchKenari({ apiKey: "kn-test" });
    expect(calls).toBe(warm + 1);
  });

  test("coupon expiry wins for plan.endsAt", async () => {
    stubFetch((url) =>
      url.pathname.endsWith("/account/quota")
        ? {
            body: {
              ...quotaBody,
              coupon: {
                name: "Launch",
                used_rp: 0,
                remaining_rp: 50_000,
                expires_at: "2026-12-05T00:00:00Z",
                scope_models: [],
              },
            },
          }
        : defaultRoute(url),
    );
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.plan?.endsAt).toBe("2026-12-05T00:00:00Z");
    expect(view.coupon?.name).toBe("Launch");
    expect(view.coupon?.remainingRp).toBe(50_000);
  });

  test("null plan is undefined", async () => {
    stubFetch((url) =>
      url.pathname.endsWith("/account/quota")
        ? { body: { plan: null, coupon: null, alert_pct: 80 } }
        : defaultRoute(url),
    );
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.plan).toBeUndefined();
    expect(view.coupon).toBeUndefined();
  });

  test("quota failure keeps balance and usage, records error", async () => {
    stubFetch((url) =>
      url.pathname.endsWith("/account/quota") ? { status: 403 } : defaultRoute(url),
    );
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.plan).toBeUndefined();
    expect(view.error).toContain("quota: HTTP 403");
    expect(view.balance?.availableRp).toBeCloseTo(24_998.5);
    expect(view.usage?.["24h"]?.requests).toBe(13);
  });

  test("one usage range failing leaves the others", async () => {
    stubFetch((url) => {
      if (url.pathname.endsWith("/usage") && url.searchParams.get("range") === "today") {
        return { status: 500 };
      }
      return defaultRoute(url);
    });
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.usage?.today).toBeUndefined();
    expect(view.usage?.["24h"]?.requests).toBe(13);
    expect(view.error).toContain("usage today: HTTP 500");
  });

  test("a failing log keeps the usage summaries", async () => {
    stubFetch((url) => {
      if (url.pathname.endsWith("/usage/log")) return { status: 429 };
      return defaultRoute(url);
    });
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.usage?.["24h"]?.requests).toBe(13);
    expect(view.series?.["7d"]?.length).toBe(7);
    expect(view.series?.today).toBeUndefined();
    expect(view.error).toContain("usage log: HTTP 429");
  });

  test("weekly reset unavailable carries the reason", async () => {
    stubFetch((url) =>
      url.pathname.endsWith("/account/quota")
        ? {
            body: {
              ...quotaBody,
              plan: {
                ...quotaBody.plan,
                weekly_reset: { available: false, refill_rp: 0, reason: "used" },
              },
            },
          }
        : defaultRoute(url),
    );
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.plan?.weeklyReset?.available).toBe(false);
    expect(view.plan?.weeklyReset?.refillRp).toBe(0);
    expect(view.plan?.weeklyReset?.reason).toBe("used");
  });

  test("weekly reset null stays undefined", async () => {
    stubFetch((url) =>
      url.pathname.endsWith("/account/quota")
        ? {
            body: {
              ...quotaBody,
              plan: { ...quotaBody.plan, weekly_reset: null },
            },
          }
        : defaultRoute(url),
    );
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.plan?.weeklyReset).toBeUndefined();
  });

  test("weekly reset with unknown reason keeps status without reason", async () => {
    stubFetch((url) =>
      url.pathname.endsWith("/account/quota")
        ? {
            body: {
              ...quotaBody,
              plan: {
                ...quotaBody.plan,
                weekly_reset: { available: false, refill_rp: 0, reason: "tomorrow" },
              },
            },
          }
        : defaultRoute(url),
    );
    const view = await fetchKenari({ apiKey: "kn-test" });
    expect(view.plan?.weeklyReset?.available).toBe(false);
    expect(view.plan?.weeklyReset?.reason).toBeUndefined();
  });

  test("empty api key fails without a request", async () => {
    stubFetch(() => ({ status: 404 }));
    const view = await fetchKenari({ apiKey: "" });
    expect(view.error).toContain("apiKey");
  });
});
