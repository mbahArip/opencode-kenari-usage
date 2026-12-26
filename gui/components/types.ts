// Mirror of the server snapshot payload (lib/payload.ts). The GUI folder is
// loaded on its own, so these types cannot be imported from the server code.

export type Language = "en" | "id";
export type CurrencyPreference = "system" | "USD" | "IDR";
export type CurrencyCode = "USD" | "IDR";
export type IndicatorStyle = "ring" | "bar";
export type IndicatorDirection = "used" | "remaining";
export type PacePrecision = 1 | 2;
export type UsageRange = "today" | "24h" | "7d" | "30d";
export type PanelRange = "today" | "7d" | "30d";
export type PanelMetric = "requests" | "cost";
export type PanelTab = "usage" | "models";
export type CatalogView = "table" | "rows";
export type QuotaTone = "success" | "warning" | "danger";
export type WeeklyResetReason = "used" | "week_unused" | "month_exhausted" | "not_eligible";

export interface SystemNotice {
  readonly id: string;
  readonly key: string;
  readonly message: string;
  readonly at: number;
  readonly resolvedAt?: number;
}

export interface NoticeState {
  readonly active: ReadonlyArray<SystemNotice>;
  readonly history: ReadonlyArray<SystemNotice>;
  readonly lastSeenAt: number;
}
export type PaceStatus =
  | "on-track"
  | "tight"
  | "will-exceed"
  | "limit-reached"
  | "insufficient-data"
  | "window-ended";

export interface PublicSettings {
  readonly hasApiKey: boolean;
  readonly apiKeyPreview: string;
  readonly language: Language;
  readonly currency: CurrencyPreference;
  readonly indicator: IndicatorStyle;
  readonly indicatorDirection: IndicatorDirection;
  readonly pacePrecision: PacePrecision;
  readonly refreshSeconds: number;
  readonly defaultCatalogView: CatalogView;
  readonly defaultPanelMetric: PanelMetric;
  readonly defaultPanelRange: PanelRange;
  readonly defaultPopoverRange: UsageRange;
  readonly defaultPanelTab: PanelTab;
}

export interface QuotaWindow {
  readonly budgetRp: number;
  readonly usedRp: number;
  readonly remainingRp: number;
  readonly usedFrac: number;
  readonly resetsAt?: string;
}

export interface PaceRange {
  readonly lowPct: number;
  readonly highPct: number;
}

export interface PaceDetail {
  readonly status: PaceStatus;
  readonly usedPct: number;
  readonly elapsedPct: number;
  readonly projectedPct?: number;
  readonly projectedRange?: PaceRange;
  readonly runOutIn?: string;
  readonly runOutBeforeReset?: string;
  readonly resetsIn?: string;
  readonly dataAgeMs: number;
  readonly stale: boolean;
  readonly safeDailyPct?: number;
  readonly currentDailyPct?: number;
  readonly runOutRange?: {
    readonly earliestBeforeReset: string;
    readonly latestBeforeReset?: string;
  };
}

export interface WindowPayload extends QuotaWindow {
  readonly usedPct: number;
  readonly tone: QuotaTone;
  readonly pace?: PaceDetail;
}

export interface WeeklyResetStatus {
  readonly available: boolean;
  readonly refillRp: number;
  readonly reason?: WeeklyResetReason;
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

export interface KenariCoupon {
  readonly name?: string;
  readonly expiresAt?: string;
  readonly remainingRp?: number;
}

export interface KenariBalance {
  readonly balanceRp: number;
  readonly availableRp: number;
  readonly reservedRp: number;
}

export interface UsageModel {
  readonly model: string;
  readonly requests: number;
  readonly input: number;
  readonly tokens: number;
  readonly cached: number;
  readonly costRp: number;
  readonly catalogRp: number;
}

export interface UsageBlock {
  readonly requests: number;
  readonly input: number;
  readonly tokens: number;
  readonly cached: number;
  readonly costRp: number;
  readonly catalogRp: number;
  readonly byModel: ReadonlyArray<UsageModel>;
}

export interface UsagePoint {
  readonly label: string;
  readonly at?: number;
  readonly requests: number;
  readonly costRp: number;
  readonly catalogRp?: number;
}

export interface ModelPoint {
  readonly cost: number;
  readonly tokens: number;
  readonly input: number;
  readonly output: number;
  readonly reasoning: number;
  readonly cache: number;
  readonly sessions: number;
}

export interface UsageSlice {
  readonly sessions: number;
  readonly cost: number;
  readonly tokens: number;
  readonly input: number;
  readonly output: number;
  readonly reasoning: number;
  readonly cache: number;
  readonly byModel: Record<string, ModelPoint>;
}

export interface UsageSummary {
  readonly today: UsageSlice;
  readonly last24h: UsageSlice;
  readonly last7d: UsageSlice;
  readonly last30d: UsageSlice;
}

export interface UsageMeta {
  readonly syncedAt: number;
  readonly estimated: boolean;
}

export interface CatalogPricing {
  readonly inputPerM: number;
  readonly outputPerM: number;
  readonly cacheReadPerM?: number;
  readonly cacheWritePerM?: number;
}

export type ReasoningOption = "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export interface CatalogModel {
  readonly rank: number;
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly free: boolean;
  readonly subscriberOnly: boolean;
  readonly included: boolean;
  readonly contextLength?: number;
  readonly maxOutputTokens?: number;
  readonly inputModalities: ReadonlyArray<string>;
  readonly outputModalities: ReadonlyArray<string>;
  readonly reasoning: boolean;
  readonly reasoningOptions: ReadonlyArray<ReasoningOption>;
  readonly toolCall: boolean;
  readonly pricing: CatalogPricing;
  readonly originalPricing?: CatalogPricing;
  readonly discountPct?: number;
  readonly promoTeaser?: string;
  readonly marketInputPerM?: number;
  readonly marketOutputPerM?: number;
  readonly sunsetAt?: number;
}

export interface CatalogFreeTier {
  readonly rpm: number;
  readonly daily: number;
}

export interface SnapshotPayload {
  readonly ready: boolean;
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
