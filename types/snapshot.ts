// ponytail: Snapshot mirrors the RPC output struct by hand. The window bundle
// cannot import ../../rpc.js (even type-only): gui() preset rejects @opencode/plugin.
// Keep in sync with SnapshotOutputSchema in rpc.ts.
export interface QuotaWindow {
  readonly budgetRp: number;
  readonly usedRp: number;
  readonly remainingRp: number;
  readonly usedFrac: number;
  readonly resetsAt?: string;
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

export type UsageRange = "today" | "24h" | "7d" | "30d";

export interface UsagePoint {
  readonly label: string;
  /** Bucket start in epoch ms, so the GUI can format local time. */
  readonly at?: number;
  readonly requests: number;
  readonly costRp: number;
  /** Kenari's catalog value of the usage in the bucket (nonzero on plan billing). */
  readonly catalogRp?: number;
}

export type WeeklyResetReason = "used" | "week_unused" | "month_exhausted" | "not_eligible";

/** One system notification: a resource error or a one-off failure. */
export interface SystemNotice {
  readonly id: string;
  /** Stable key of the underlying condition (resource name, `updateModels`). */
  readonly key: string;
  readonly message: string;
  /** First seen, epoch ms. Also the sort key for history. */
  readonly at: number;
  readonly resolvedAt?: number;
}

export interface NoticeState {
  readonly active: ReadonlyArray<SystemNotice>;
  readonly history: ReadonlyArray<SystemNotice>;
  /** Epoch ms when the notifications popover was last opened. */
  readonly lastSeenAt: number;
}

export interface WeeklyResetStatus {
  readonly available: boolean;
  readonly refillRp: number;
  readonly reason?: WeeklyResetReason;
}

export interface KenariPlan {
  readonly name?: string;
  readonly endsAt?: string;
  readonly alertPct?: number;
  readonly windows: {
    readonly week?: QuotaWindow;
    readonly month?: QuotaWindow;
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

export interface KenariView {
  readonly plan?: KenariPlan;
  readonly coupon?: KenariCoupon;
  readonly balance?: KenariBalance;
  readonly usage?: Partial<Record<UsageRange, UsageBlock>>;
  readonly series?: Partial<Record<UsageRange, ReadonlyArray<UsagePoint>>>;
  readonly modelNames?: Record<string, string>;
  readonly error?: string;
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

export interface Snapshot {
  readonly usage: {
    readonly today: UsageSlice;
    readonly last7d: UsageSlice;
    readonly last30d: UsageSlice;
  };
  readonly kenari: KenariView;
  readonly colors: Record<string, string>;
  readonly modelColors: Record<string, string>;
  readonly providerNames: Record<string, string>;
  readonly errors: ReadonlyArray<string>;
  readonly fetchedAt: number;
  readonly refreshSeconds: number;
}

export interface SliceTotals {
  readonly cost: number;
  readonly tokens: number;
  readonly input: number;
  readonly output: number;
  readonly cache: number;
  readonly cacheShare: number;
}

/** Prices in Rupiah per 1,000,000 tokens. */
export interface CatalogPricing {
  readonly inputPerM: number;
  readonly outputPerM: number;
  readonly cacheReadPerM?: number;
  readonly cacheWritePerM?: number;
}

export const REASONING_OPTIONS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;
export type ReasoningOption = (typeof REASONING_OPTIONS)[number];

export interface CatalogModel {
  /** Position in the live catalog, 1-based. */
  readonly rank: number;
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly free: boolean;
  /** Subscription accounts only, so a plan covers it. */
  readonly subscriberOnly: boolean;
  /** Free or covered by the active subscription. */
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

export interface CatalogData {
  readonly models: ReadonlyArray<CatalogModel>;
  readonly usdIdrRate: number;
  readonly freeTier?: CatalogFreeTier;
}
