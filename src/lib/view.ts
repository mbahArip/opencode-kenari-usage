// ponytail: pure view helpers. No imports beyond types — dependency-free so the
// window bundle stays light and this file is safe to import from tests.
import type { KenariView, Snapshot, UsageSlice } from "../types/snapshot.js";

export function worstTone(
  percent: number | undefined,
): "success" | "warning" | "danger" | undefined {
  if (percent === undefined) return undefined;
  if (percent >= 1) return "danger";
  if (percent >= 0.8) return "warning";
  return "success";
}

export function resetLabel(resetAt: string | undefined, now = Date.now()): string | undefined {
  if (!resetAt) return undefined;
  const ms = Date.parse(resetAt) - now;
  if (!Number.isFinite(ms) || ms <= 0) return undefined;
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `resets ${days}d ${hours % 24}h`;
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  if (hours > 0) return `resets ${hours}h ${minutes}m`;
  return `resets ${minutes}m`;
}

export function resetShort(resetAt: string | undefined, now = Date.now()): string | undefined {
  return resetLabel(resetAt, now)?.replace("resets ", "");
}

const RELATIVE_UNITS: Array<{ unit: Intl.RelativeTimeFormatUnit; ms: number }> = [
  { unit: "day", ms: 86_400_000 },
  { unit: "hour", ms: 3_600_000 },
  { unit: "minute", ms: 60_000 },
];

export function resetRelative(
  resetAt: string | undefined,
  now = Date.now(),
  locale = "en",
): string | undefined {
  if (!resetAt) return undefined;
  const ms = Date.parse(resetAt) - now;
  if (!Number.isFinite(ms)) return undefined;
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (ms <= 0) {
    const ago = -ms;
    const unit = RELATIVE_UNITS.find(({ ms: size }) => ago >= size) ?? RELATIVE_UNITS[2];
    if (!unit) return undefined;
    return fmt.format(-Math.round(ago / unit.ms), unit.unit);
  }
  const unit = RELATIVE_UNITS.find(({ ms: size }) => ms >= size) ?? RELATIVE_UNITS[2];
  if (!unit) return undefined;
  return fmt.format(Math.round(ms / unit.ms), unit.unit);
}

export function pillTone(
  snapshot: Snapshot | undefined,
): "success" | "warning" | "danger" | undefined {
  if (!snapshot) return undefined;
  let worst: "success" | "warning" | "danger" | undefined;
  for (const quota of snapshot.kenari.quotas) {
    const tone = worstTone(quota.percent);
    if (tone === "danger") return "danger";
    if (tone === "warning") worst = "warning";
    else if (tone === "success" && worst === undefined) worst = "success";
  }
  return worst;
}

export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(Math.round(tokens));
}

export function splitModelKey(model: string): { provider: string; name: string } {
  const slash = model.indexOf("/");
  if (slash < 0) return { provider: "unknown", name: model };
  return { provider: model.slice(0, slash), name: model.slice(slash + 1) };
}

export function pillLabel(
  snapshot: Snapshot | undefined,
  kenari: KenariView | undefined,
  now = Date.now(),
): { text: string; title: string } {
  if (!snapshot || !kenari || kenari.pill.length === 0) return { text: "", title: "" };
  const parts = kenari.pill.map((chip) => {
    const pct = chip.percent === undefined ? "-" : `${Math.round(chip.percent * 100)}%`;
    const reset = resetShort(chip.resetAt, now);
    return reset ? `${chip.label}${pct} - ${reset}` : `${chip.label}${pct}`;
  });
  const title = kenari.pill
    .map((chip) => {
      const pct = chip.percent === undefined ? "unknown" : `${Math.round(chip.percent * 100)}%`;
      const reset = resetRelative(chip.resetAt, now);
      return `${chip.key}: ${pct}${reset ? `, resets ${reset}` : ""}`;
    })
    .join("; ");
  return { text: `Kenari ・ ${parts.join(" ・ ")}`, title: `Kenari: ${title}` };
}

export function todaySpendLabel(snapshot: Snapshot | undefined): string {
  if (!snapshot) return "";
  return `$${snapshot.usage.today.cost.toFixed(2)} · ${formatTokens(snapshot.usage.today.tokens)}`;
}

export function colorForModel(model: string, colors: Record<string, string>): string {
  let best: string | undefined;
  let bestLen = -1;
  for (const [prefix, color] of Object.entries(colors)) {
    if (model.startsWith(prefix) && prefix.length > bestLen) {
      best = color;
      bestLen = prefix.length;
    }
  }
  if (best) return best;
  let hash = 0;
  for (let i = 0; i < model.length; i++) hash = (hash * 31 + model.charCodeAt(i)) >>> 0;
  return `hsl(${hash % 360} 60% 65%)`;
}

export function colorForProvider(provider: string, colors: Record<string, string>): string {
  return colorForModel(`${provider}/`, colors);
}

export function providerDisplayName(providerID: string, names: Record<string, string>): string {
  if (names[providerID]) return names[providerID] as string;
  const needle = providerID.toLowerCase();
  for (const [id, name] of Object.entries(names)) {
    if (id.toLowerCase() === needle) return name;
  }
  return providerID;
}

export function sharePercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, (part / total) * 100));
}

export function sliceTotals(slice: UsageSlice): {
  cost: number;
  tokens: number;
  input: number;
  output: number;
  cache: number;
  cacheShare: number;
} {
  const base = slice.input + slice.output + slice.reasoning;
  return {
    cost: slice.cost,
    tokens: slice.tokens,
    input: slice.input,
    output: slice.output,
    cache: slice.cache,
    cacheShare: base > 0 ? Math.min(100, Math.max(0, (slice.cache / base) * 100)) : 0,
  };
}

export function updatedAgo(fetchedAt: number | undefined, now = Date.now()): string {
  if (!fetchedAt) return "";
  const ago = Math.max(0, now - fetchedAt);
  if (ago < 60_000) return "updated just now";
  const minutes = Math.floor(ago / 60_000);
  if (minutes < 60) return `updated ${minutes}m ago`;
  return `updated ${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
}
