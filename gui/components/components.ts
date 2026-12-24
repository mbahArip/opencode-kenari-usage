import ui from "@opencode/ui";
import { formatElapsed } from "./format";
import type { AppContext } from "./state";
import type { CatalogModel, IndicatorDirection, QuotaTone, SnapshotPayload } from "./types";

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

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number): string => {
    const k = (n + hue / 30) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

function hashOf(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Final avalanche so similar model names (deepseek-v4-1 vs deepseek-v4-pro) diverge.
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x45d9f3b);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

const PROVIDER_ORDER: ReadonlyArray<string> = [
  "deepseek",
  "meta",
  "kenari",
  "openai",
  "anthropic",
  "google",
  "qwen",
  "moonshotai",
  "x-ai",
  "nvidia",
  "mistralai",
  "z-ai",
  "amazon",
  "liquid",
  "minimax",
  "tencent",
  "upstage",
  "xiaomi",
];

// Golden-angle stepping gives every successive entry a well-separated hue.
const GOLDEN_ANGLE = 137.508;

/** Provider chip color: evenly spread across the hue wheel by provider order. */
export function providerColor(provider: string): string {
  const slug = provider.toLowerCase();
  const index = PROVIDER_ORDER.indexOf(slug);
  const hue = index >= 0 ? (index * GOLDEN_ANGLE) % 360 : hashOf(provider) % 360;
  return hslToHex(hue, 0.55, 0.5);
}

/** Per-model hex color, brighter and separate from provider chip colors. */
export function modelColor(model: string, catalog: ReadonlyArray<CatalogModel>): string {
  const bare = model.slice(model.lastIndexOf("/") + 1);
  const index = catalog.findIndex((item) => item.id === bare);
  // Hash fallback spreads unknown models around the wheel instead of pinning them to one hue.
  const hue = index >= 0 ? ((index + 1) * GOLDEN_ANGLE) % 360 : hashOf(bare) % 360;
  return hslToHex(hue, 0.78, 0.66);
}

/** Provider for an OpenCode model key, resolved through the Kenari catalog. */
export function providerForModel(model: string, catalog: ReadonlyArray<CatalogModel>): string {
  const bare = model.slice(model.lastIndexOf("/") + 1);
  const entry = catalog.find((item) => item.id === bare);
  if (entry) return entry.provider;
  const slash = model.indexOf("/");
  return slash < 0 ? "unknown" : model.slice(0, slash);
}

/** Black or white, whichever stays readable on the given hex background. */
export function contrastTextColor(hex: string): HexColor {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? [...raw].map((c) => `${c}${c}`).join("") : raw.slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.55 ? "#000000" : "#ffffff";
}

const PROVIDER_ICONS: Record<string, IconName> = {
  amazon: "ockq:provider/amazon",
  anthropic: "ockq:provider/anthropic",
  deepseek: "ockq:provider/deepseek",
  google: "ockq:provider/google",
  kenari: "ockq:provider/kenari",
  liquid: "ockq:provider/liquid",
  meta: "ockq:provider/meta",
  minimax: "ockq:provider/minimax",
  mistralai: "ockq:provider/mistralai",
  moonshotai: "ockq:provider/moonshotai",
  nvidia: "ockq:provider/nvidia",
  openai: "ockq:provider/openai",
  qwen: "ockq:provider/qwen",
  tencent: "ockq:provider/tencent",
  upstage: "ockq:provider/upstage",
  "x-ai": "ockq:provider/x-ai",
  xiaomi: "ockq:provider/xiaomi",
  "z-ai": "ockq:provider/z-ai",
} as const;

/** Provider icon name; falls back to the builtin archive glyph. */
export function providerIcon(provider: string): IconName {
  const slug = provider.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return PROVIDER_ICONS[slug] ?? "providers";
}

export function splitModelKey(model: string): { provider: string; name: string } {
  const slash = model.indexOf("/");
  if (slash < 0) return { provider: "unknown", name: model };
  return { provider: model.slice(0, slash), name: model.slice(slash + 1) };
}
