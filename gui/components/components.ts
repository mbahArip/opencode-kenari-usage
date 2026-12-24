import ui from "@opencode/ui";
import { formatElapsed } from "./format";
import type { AppContext } from "./state";
import type { IndicatorDirection, IndicatorStyle, QuotaTone, SnapshotPayload } from "./types";

export const KENARI_ICON = "ockq:kenari";
export const SIZE = {
  "2xs": 2,
  xs: 4,
  sm: 6,
  default: 8,
  lg: 12,
  xl: 16,
  "2xl": 20,
  "3xl": 24,
};
export const TEXTSIZE = {
  xs: 8,
  sm: 10,
  default: 12,
  lg: 14,
  xl: 16,
  "2xl": 18,
  "3xl": 20,
  "4xl": 24,
};

export function Header(
  app: AppContext,
  extra?: (UiNode | string | number | null | undefined | false)[],
) {
  return ui.row({ align: "end", gap: SIZE.default }, [
    kenariImage(TEXTSIZE["3xl"]),
    ui.text(app.t("popover.title"), { size: TEXTSIZE.lg, weight: "semibold", grow: 1 }),
    ...(extra ?? []),
  ]);
}

/**
 * Step-quantized usage icon: `ockq:<indicator>/<0..100>` (see scripts/gen-indicators.ts).
 * `used` fills as usage grows; `remaining` starts full and drains as usage grows.
 */
export function quotaIndicatorIcon(
  style: IndicatorStyle,
  direction: IndicatorDirection,
  usedPct: number,
): IconName {
  const usedStep = Math.min(100, Math.max(0, Math.ceil(usedPct / 5) * 5));
  const step = direction === "remaining" ? 100 - usedStep : usedStep;
  return `ockq:${style}/${step}`;
}

/** Progress-bar fraction for the indicator fill direction. */
export function quotaFillFraction(direction: IndicatorDirection, usedFrac: number): number {
  return direction === "remaining" ? 1 - usedFrac : usedFrac;
}

/** Whole-percent label matching the fill direction. */
export function quotaFillPct(direction: IndicatorDirection, usedPct: number): number {
  return direction === "remaining" ? 100 - usedPct : usedPct;
}

/** Semantic ring color for the quota usage tone. */
export const QUOTA_TONE_COLOR: Record<QuotaTone, SemanticToken> = {
  success: "status-success",
  warning: "status-warning",
  danger: "status-danger",
};

/** Bundled Kenari mark from gui/icons/kenari.svg (synced by `bun run icon:sync`). */
export function kenariImage(size: number): UiNode {
  return ui.image(
    { src: "icons/kenari.svg", w: size, h: size, fit: "contain", radius: 4 },
    ui.icon(KENARI_ICON, { size, color: "icon-base" }),
  );
}

export function hasKenariData(snapshot: SnapshotPayload): boolean {
  return Boolean(snapshot.plan || snapshot.balance || Object.keys(snapshot.usage).length > 0);
}

export function resetLabel(app: AppContext, resetsAt: string | undefined): string {
  const ms = resetsAt ? Date.parse(resetsAt) - app.now() : Number.NaN;
  if (!Number.isFinite(ms) || ms <= 1000) {
    return app.t("quota.resetsNow");
  }
  return app.t("quota.resetsIn", { when: formatElapsed(ms, app.language()) });
}

export function resetNode(app: AppContext, resetsAt: string | undefined): UiNode {
  return ui.text(resetLabel(app, resetsAt), { size: TEXTSIZE.default, color: "text-weaker" });
}

const PROVIDER_PALETTE = [
  "#f472b6",
  "#60a5fa",
  "#34d399",
  "#fbbf24",
  "#a78bfa",
  "#fb923c",
  "#22d3ee",
  "#f87171",
] as const;

export function providerColor(provider: string): string {
  let hash = 0;
  for (let i = 0; i < provider.length; i += 1) {
    hash = (hash * 31 + provider.charCodeAt(i)) >>> 0;
  }
  return PROVIDER_PALETTE[hash % PROVIDER_PALETTE.length] ?? PROVIDER_PALETTE[0];
}

export function splitModelKey(model: string): { provider: string; name: string } {
  const slash = model.indexOf("/");
  if (slash < 0) return { provider: "unknown", name: model };
  return { provider: model.slice(0, slash), name: model.slice(slash + 1) };
}
