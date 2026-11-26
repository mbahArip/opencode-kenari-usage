// ponytail: kenari-only fetch. Single endpoint, week/month windows.
// No retry/backoff: add when kenari starts rate-limiting poll cycles.
import type { KenariConfig } from "../types/config.js";
import type { PillChip, PlanStat } from "../types/snapshot.js";
import { fetchWithAuth } from "./auth.js";
import { getPath, toNumber, toStringValue } from "./path.js";
import { formatMoney } from "./rates.js";

export interface QuotaWindow {
  id: string;
  key: string;
  section: string;
  account: string | undefined;
  title: string;
  used: number;
  limit: number | undefined;
  remaining: number | undefined;
  percent: number | undefined;
  resetAt: string | undefined;
  currency: string;
  display: string;
}

export interface PlanInfo {
  title: string;
  name: string | undefined;
  endsAt: string | undefined;
  stats: Array<PlanStat>;
}

export interface KenariSnapshot {
  quotas: Array<QuotaWindow>;
  pill: Array<PillChip>;
  usageRange: "today" | "7d" | "30d";
  plan: PlanInfo | undefined;
  error: string | undefined;
}

const QUOTA_URL = "https://kenari.id/v1/account/quota";

const WINDOWS = [
  { key: "week", section: "Weekly" },
  { key: "month", section: "Monthly" },
] as const;

const DEFAULT_PILL = [
  { match: "week", label: "W" },
  { match: "month", label: "M" },
];

function buildWindow(
  key: string,
  section: string,
  entry: unknown,
  currency: string,
): QuotaWindow | undefined {
  const used = toNumber(getPath(entry, "used_rp"));
  const limit = toNumber(getPath(entry, "budget_rp"));
  if (used === undefined && limit === undefined) return undefined;
  const finalUsed = used ?? 0;
  const remaining = limit !== undefined && used !== undefined ? limit - used : undefined;
  const percent =
    limit !== undefined && limit > 0 ? Math.min(1, Math.max(0, finalUsed / limit)) : undefined;
  return {
    id: `kenari:${section}:${key}:local`,
    key,
    section,
    account: undefined,
    title: `${section} · ${key}`,
    used: finalUsed,
    limit,
    remaining,
    percent,
    resetAt: toStringValue(getPath(entry, "resets_at")),
    currency,
    display: formatMoney(finalUsed, currency),
  };
}

export function resolvePill(
  chips: ReadonlyArray<{ match: string; label: string }> | undefined,
  quotas: ReadonlyArray<QuotaWindow>,
): Array<PillChip> {
  const wanted = chips && chips.length > 0 ? chips : DEFAULT_PILL;
  const out: Array<PillChip> = [];
  for (const chip of wanted) {
    const needle = chip.match.toLowerCase();
    const matches = quotas.filter(
      (q) => q.key.toLowerCase().includes(needle) || q.section.toLowerCase().includes(needle),
    );
    if (matches.length === 0) continue;
    const worst = matches.reduce((a, b) => ((b.percent ?? 0) > (a.percent ?? 0) ? b : a));
    out.push({
      key: chip.match,
      label: chip.label,
      percent: worst.percent,
      resetAt: worst.resetAt,
    });
  }
  return out;
}

export function resolveStats(
  refs: ReadonlyArray<string> | undefined,
  quotas: ReadonlyArray<QuotaWindow>,
): Array<PlanStat> {
  if (!refs) return [];
  return refs.flatMap((ref) => {
    const needle = ref.toLowerCase();
    return quotas
      .filter((q) => q.section.toLowerCase() === needle || q.key.toLowerCase() === needle)
      .map((q) => ({
        label: q.section,
        display: q.display,
        percent: q.percent,
        resetAt: q.resetAt,
      }));
  });
}

export async function fetchKenari(
  config: KenariConfig,
  signal?: AbortSignal,
): Promise<KenariSnapshot> {
  const quotas: Array<QuotaWindow> = [];
  let plan: PlanInfo | undefined;
  let error: string | undefined;
  try {
    if (!config.apiKey) throw new Error("kenari apiKey is empty (set KENARI_API_KEY)");
    const res = await fetchWithAuth(QUOTA_URL, config.apiKey, { signal });
    if (!res.ok) throw new Error(`quota failed: ${res.status}`);
    const body: unknown = await res.json();
    const windows = getPath(body, "plan.windows");
    for (const { key, section } of WINDOWS) {
      const w = buildWindow(key, section, getPath(windows, key), "IDR");
      if (w) quotas.push(w);
    }
    if (quotas.length === 0) throw new Error("quota response had no week/month windows");
    plan = {
      title: "Plan",
      name: toStringValue(getPath(body, "plan.name")),
      endsAt:
        toStringValue(getPath(body, "coupon.expires_at")) ??
        toStringValue(getPath(body, "plan.windows.month.resets_at")),
      stats: resolveStats(["Monthly"], quotas),
    };
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  return {
    quotas,
    pill: resolvePill(config.pill, quotas),
    usageRange: config.usageRange ?? "30d",
    plan,
    error,
  };
}
