import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  fetchBalanceView,
  fetchDailySeries,
  fetchLogSeries,
  fetchQuotaView,
  fetchUsageView,
} from "../lib/kenari.js";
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

describe("fetchQuotaView", () => {
  test("maps plan, windows and weekly reset", async () => {
    stubFetch(defaultRoute);
    const { plan, coupon } = await fetchQuotaView("kn-test");
    expect(plan?.name).toBe("Indie");
    expect(plan?.alertPct).toBe(80);
    expect(plan?.endsAt).toBe("2026-12-20T00:00:00Z");
    expect(plan?.windows.week?.budgetRp).toBe(75_000);
    expect(plan?.windows.week?.usedFrac).toBeCloseTo(0.4533);
    expect(plan?.windows.week?.remainingRp).toBe(41_000);
    expect(plan?.weeklyReset?.available).toBe(true);
    expect(plan?.weeklyReset?.refillRp).toBe(12_000);
    expect(plan?.weeklyReset?.reason).toBeUndefined();
    expect(coupon).toBeUndefined();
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
    const { plan, coupon } = await fetchQuotaView("kn-test");
    expect(plan?.endsAt).toBe("2026-12-05T00:00:00Z");
    expect(coupon?.name).toBe("Launch");
    expect(coupon?.remainingRp).toBe(50_000);
  });

  test("null plan is undefined", async () => {
    stubFetch((url) =>
      url.pathname.endsWith("/account/quota")
        ? { body: { plan: null, coupon: null, alert_pct: 80 } }
        : defaultRoute(url),
    );
    const { plan, coupon } = await fetchQuotaView("kn-test");
    expect(plan).toBeUndefined();
    expect(coupon).toBeUndefined();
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
    const { plan } = await fetchQuotaView("kn-test");
    expect(plan?.weeklyReset?.available).toBe(false);
    expect(plan?.weeklyReset?.refillRp).toBe(0);
    expect(plan?.weeklyReset?.reason).toBe("used");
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
    const { plan } = await fetchQuotaView("kn-test");
    expect(plan?.weeklyReset).toBeUndefined();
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
    const { plan } = await fetchQuotaView("kn-test");
    expect(plan?.weeklyReset?.available).toBe(false);
    expect(plan?.weeklyReset?.reason).toBeUndefined();
  });
});

describe("fetchBalanceView", () => {
  test("maps balance in rupiah", async () => {
    stubFetch(defaultRoute);
    const balance = await fetchBalanceView("kn-test");
    expect(balance?.balanceRp).toBeCloseTo(25_000);
    expect(balance?.availableRp).toBeCloseTo(24_998.5);
    expect(balance?.reservedRp).toBeCloseTo(1.5);
  });
});

describe("fetchUsageView", () => {
  test("aggregates per-range usage by model", async () => {
    stubFetch(defaultRoute);
    const day = await fetchUsageView("kn-test", "24h");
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

    const today = await fetchUsageView("kn-test", "today");
    expect(today?.requests).toBe(1);
    const week = await fetchUsageView("kn-test", "7d");
    expect(week?.requests).toBe(13);
  });
});

describe("fetchLogSeries", () => {
  test("builds hourly series for today and 24h", async () => {
    stubFetch(defaultRoute);
    const series = await fetchLogSeries("kn-test");

    const rolling = series["24h"];
    expect(rolling.length).toBe(24);
    expect(rolling[0]?.label).toBe("11:00");
    expect(rolling[0]?.at).toBe(NOW - 23 * 3_600_000 - (NOW % 3_600_000));
    expect(rolling[1]?.label).toBe("12:00");
    expect(rolling[1]?.requests).toBe(1);
    expect(rolling[rolling.length - 1]?.label).toBe("10:00");
    expect(rolling[rolling.length - 1]?.requests).toBe(1);
    expect(rolling[rolling.length - 1]?.costRp).toBeCloseTo(128);
    expect(rolling[22]?.requests).toBe(1);

    const today = series.today;
    expect(today.length).toBe(11);
    expect(today[0]?.label).toBe("00:00");
    expect(today[0]?.at).toBe(Date.parse("2026-11-24T00:00:00Z"));
    expect(today[today.length - 1]?.label).toBe("10:00");
    expect(today.reduce((sum, point) => sum + point.requests, 0)).toBe(2);
  });
});

describe("fetchDailySeries", () => {
  test("builds daily series with timestamps", async () => {
    stubFetch(defaultRoute);
    const week = await fetchDailySeries("kn-test", "7d");
    expect(week.length).toBe(7);
    expect(week[0]?.label).toBe("2026-11-18");
    expect(week[0]?.at).toBe(Date.parse("2026-11-18T00:00:00Z"));
    expect(week[6]?.label).toBe("2026-11-24");
    expect(week[6]?.at).toBe(Date.parse("2026-11-24T00:00:00Z"));
    expect(week[6]?.requests).toBe(6);
    expect(week[6]?.costRp).toBeCloseTo(6);
    const month = await fetchDailySeries("kn-test", "30d");
    expect(month.length).toBe(30);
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
});
