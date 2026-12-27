import type { Settings } from "../types/config.js";
import type {
  CatalogData,
  CatalogFreeTier,
  CatalogModel,
  KenariBalance,
  KenariCoupon,
  KenariPlan,
  NoticeState,
  PublicSettings,
  QuotaWindow,
  UsageBlock,
  UsagePoint,
  UsageRange,
  WeeklyResetStatus,
} from "../types/index.js";
import { publicSettings } from "./config.js";
import { mergeUsage, type UsageMeta } from "./hybrid.js";
import { EMPTY_NOTICES } from "./notifications.js";
import type { UsageSummary } from "./usage.js";
import {
  baselineFromSeries,
  type PaceDetail,
  paceDetail,
  type QuotaTone,
  quotaTone,
} from "./view.js";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;
const HOUR_MS = 3_600_000;

export interface KenariData {
  readonly plan?: KenariPlan;
  readonly coupon?: KenariCoupon;
  readonly balance?: KenariBalance;
  readonly usage: Partial<Record<UsageRange, UsageBlock>>;
  readonly series: Partial<Record<UsageRange, ReadonlyArray<UsagePoint>>>;
  readonly catalog?: CatalogData;
  readonly localUsage: UsageSummary;
  readonly usageBaseline?: UsageSummary;
  readonly errors: ReadonlyArray<string>;
  readonly notices?: NoticeState;
  readonly fetchedAt: number;
  readonly quotaFetchedAt: number;
  readonly usageSyncedAt: number;
  readonly seriesFetchedAt: number;
  readonly version?: string;
  readonly ready: boolean;
}

export interface WindowPayload extends QuotaWindow {
  readonly usedPct: number;
  readonly tone: QuotaTone;
  readonly pace?: PaceDetail;
}

export interface PlanPayload {
  readonly name?: string;
  readonly endsAt?: string;
  readonly alertPct?: number;
  readonly windows: {
    readonly week?: WindowPayload;
    readonly month?: WindowPayload;
  };
  readonly weeklyReset?: WeeklyResetStatus;
}

export interface SnapshotPayload {
  readonly ready: boolean;
  readonly version?: string;
  readonly fetchedAt: number;
  readonly quotaFetchedAt: number;
  readonly seriesFetchedAt: number;
  readonly errors: ReadonlyArray<string>;
  readonly settings: PublicSettings;
  readonly plan?: PlanPayload;
  readonly coupon?: KenariCoupon;
  readonly balance?: KenariBalance;
  readonly usage: Partial<Record<UsageRange, UsageBlock>>;
  readonly usageMeta?: Partial<Record<UsageRange, UsageMeta>>;
  readonly series: Partial<Record<UsageRange, ReadonlyArray<UsagePoint>>>;
  readonly localUsage: UsageSummary;
  readonly catalog: ReadonlyArray<CatalogModel>;
  readonly notifications: NoticeState;
  readonly catalogMeta?: {
    readonly usdIdrRate: number;
    readonly freeTier?: CatalogFreeTier;
  };
}

function buildWindow(
  which: "week" | "month",
  window: QuotaWindow,
  data: KenariData,
  staleAfterMs: number,
  now: number,
): WindowPayload {
  const series = data.series;
  const isWeek = which === "week";
  const recentPoints = isWeek ? series["24h"] : series["7d"];
  const baselinePoints = isWeek ? series["7d"] : series["30d"];
  const profile = isWeek ? series["30d"] : undefined;
  const pace = paceDetail(window, isWeek ? WEEK_MS : MONTH_MS, {
    now,
    observedAt: data.quotaFetchedAt > 0 ? data.quotaFetchedAt : data.fetchedAt,
    staleAfterMs,
    recent: recentPoints
      ? {
          points: recentPoints,
          bucketMs: isWeek ? HOUR_MS : DAY_MS,
          lookback: isWeek ? 24 : 7,
        }
      : undefined,
    baseline: baselinePoints
      ? baselineFromSeries(baselinePoints, DAY_MS, data.fetchedAt)
      : undefined,
    profile,
  });
  return {
    ...window,
    usedPct: Math.round(window.usedFrac * 100),
    tone: quotaTone(window.usedFrac) ?? "success",
    ...(pace ? { pace } : {}),
  };
}

export function buildSnapshot(
  settings: Settings,
  data: KenariData,
  now = Date.now(),
): SnapshotPayload {
  const staleAfterMs = 2 * settings.refreshSeconds * 1000;
  const plan = data.plan
    ? {
        ...(data.plan.name === undefined ? {} : { name: data.plan.name }),
        ...(data.plan.endsAt === undefined ? {} : { endsAt: data.plan.endsAt }),
        ...(data.plan.alertPct === undefined ? {} : { alertPct: data.plan.alertPct }),
        windows: {
          ...(data.plan.windows.week
            ? {
                week: buildWindow("week", data.plan.windows.week, data, staleAfterMs, now),
              }
            : {}),
          ...(data.plan.windows.month
            ? {
                month: buildWindow("month", data.plan.windows.month, data, staleAfterMs, now),
              }
            : {}),
        },
        ...(data.plan.weeklyReset ? { weeklyReset: data.plan.weeklyReset } : {}),
      }
    : undefined;
  const catalog = data.catalog;
  const merged = mergeUsage({
    kenari: data.usage,
    local: data.localUsage,
    ...(data.usageBaseline ? { baseline: data.usageBaseline } : {}),
    ...(catalog ? { catalog } : {}),
    syncedAt: data.usageSyncedAt,
  });
  return {
    ready: data.ready,
    ...(data.version ? { version: data.version } : {}),
    fetchedAt: data.fetchedAt,
    quotaFetchedAt: data.quotaFetchedAt,
    seriesFetchedAt: data.seriesFetchedAt,
    errors: data.errors,
    settings: publicSettings(settings),
    ...(plan ? { plan } : {}),
    ...(data.coupon ? { coupon: data.coupon } : {}),
    ...(data.balance ? { balance: data.balance } : {}),
    usage: merged.usage,
    ...(Object.keys(merged.meta).length > 0 ? { usageMeta: merged.meta } : {}),
    series: data.series,
    localUsage: data.localUsage,
    catalog: catalog?.models ?? [],
    notifications: data.notices ?? EMPTY_NOTICES,
    ...(catalog && catalog.usdIdrRate > 0
      ? {
          catalogMeta: {
            usdIdrRate: catalog.usdIdrRate,
            ...(catalog.freeTier ? { freeTier: catalog.freeTier } : {}),
          },
        }
      : {}),
  };
}
