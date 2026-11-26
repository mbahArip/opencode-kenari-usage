// ponytail: Snapshot mirrors the RPC output struct by hand. The window bundle
// cannot import ../../rpc.js (even type-only): gui() preset rejects @opencode/plugin.
// Keep in sync with SnapshotOutputSchema in rpc.ts.
export interface QuotaPoint {
  readonly id: string;
  readonly key: string;
  readonly section: string;
  readonly account?: string;
  readonly title: string;
  readonly used: number;
  readonly limit?: number;
  readonly remaining?: number;
  readonly percent?: number;
  readonly resetAt?: string;
  readonly currency: string;
  readonly display: string;
}

export interface PlanStat {
  readonly label: string;
  readonly display: string;
  readonly percent?: number;
  readonly resetAt?: string;
}

export interface PlanPoint {
  readonly title: string;
  readonly name?: string;
  readonly endsAt?: string;
  readonly stats: ReadonlyArray<PlanStat>;
}

export interface PillChip {
  readonly key: string;
  readonly label: string;
  readonly percent?: number;
  readonly resetAt?: string;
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

export interface KenariView {
  readonly quotas: ReadonlyArray<QuotaPoint>;
  readonly pill: ReadonlyArray<PillChip>;
  readonly usageRange: "today" | "7d" | "30d";
  readonly plan?: PlanPoint;
  readonly error?: string;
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
