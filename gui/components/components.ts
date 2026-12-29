import ui from "@opencode/ui";
import { formatElapsed } from "./format";
import type { AppContext } from "./state";
import type {
  CatalogModel,
  IndicatorDirection,
  NoticeState,
  QuotaTone,
  SnapshotPayload,
} from "./types";

export const KENARI_ICON = "ocku:kenari";
export const KENARI_ICON_BW = "ocku:kenari-bw";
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

/** Bundled kenari mark from gui/icons/kenari.svg (updated manually from the kenari favicon). */
export function kenariImage(size: number): UiNode {
  return ui.image(
    { src: "icons/kenari.svg", w: size, h: size, fit: "contain", radius: 4 },
    ui.icon(KENARI_ICON, { size, color: "icon-base" }),
  );
}

export function hasKenariData(snapshot: SnapshotPayload): boolean {
  return Boolean(snapshot.plan || snapshot.balance || Object.keys(snapshot.usage).length > 0);
}

/** Notices created since the notifications popover was last opened. */
export function unreadNoticeCount(notices: NoticeState | undefined): number {
  if (!notices) return 0;
  const { lastSeenAt } = notices;
  return (
    notices.active.filter((notice) => notice.at > lastSeenAt).length +
    notices.history.filter((notice) => notice.at > lastSeenAt).length
  );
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

/** Raised panel section card shared by the usage and model tabs. */
export function sectionCard(children: UiNode[]): UiNode {
  return ui.col(
    {
      gap: SIZE.default,
    },
    children,
  );
}

export function sectionTitle(title: string): UiNode {
  return ui.text(title, {
    size: TEXTSIZE.xl,
    weight: "semibold",
    color: "text-strong",
  });
}

export function loadingState(app: AppContext, pad: number = SIZE.xl, minH?: number): UiNode {
  return ui.col(
    {
      align: "center",
      justify: "center",
      gap: SIZE.default,
      pad,
      w: "full",
      fill: "surface-1",
      radius: SIZE.default,
      shadow: "raised",
      minH: minH,
    },
    [ui.loader(), ui.text(app.t("loading"), { size: TEXTSIZE.default, color: "text-weak" })],
  );
}

/** Bordered frame that gives a select or field its own surface. */
export function controlBox(children: UiNode[]): UiNode {
  return ui.box(
    {
      border: "border-weak",
      fill: "surface-1",
      radius: SIZE.sm,
      clip: true,
    },
    children,
  );
}

export function readOption<T extends string>(
  value: string | undefined,
  options: ReadonlyArray<T>,
): T | undefined {
  return options.find((item) => item === value);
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

const PROVIDER_COLORS: Record<string, HexColor> = {
  // Official brand colors; curated for readability on dark chips (contrastTextColor
  // picks black/white text). Sources: OpenAI green #10A37F, Anthropic orange #D97757,
  // DeepSeek #4D6BFE, Google #4285F4, Meta #0668E1, kenari ink #1E1B1A (media kit;
  // the mark never sits on brick/red), Moonshot/Kimi #FEC230, Qwen violet #615CED,
  // Mistral #FA520F, NVIDIA #76B900, Liquid #5603AD, MiniMax #E2167E, Tencent #0052D9,
  // Amazon #FF9900, Xiaomi #FF6900, Upstage #908AF9, xAI mid-grey #8A8A8A (brand is
  // monochrome), Z.ai light blue #00A3FF.
  amazon: "#FF9900",
  anthropic: "#D97757",
  deepseek: "#4D6BFE",
  google: "#4285F4",
  kenari: "#1E1B1A",
  liquid: "#5603AD",
  meta: "#0668E1",
  minimax: "#E2167E",
  mistralai: "#FA520F",
  moonshotai: "#FEC230",
  nvidia: "#76B900",
  openai: "#10A37F",
  qwen: "#615CED",
  tencent: "#0052D9",
  upstage: "#908AF9",
  "x-ai": "#8A8A8A",
  xiaomi: "#FF6900",
  "z-ai": "#00A3FF",
} as const;

/** Provider chip color: official brand colors; hash fallback for unknown providers. */
export function providerColor(provider: string): string {
  const slug = provider.toLowerCase();
  return PROVIDER_COLORS[slug] ?? hslToHex(hashOf(provider) % 360, 0.55, 0.5);
}

/** Per-model hex color: a lighter/darker variation of its provider color. */
export function modelColor(model: string, catalog: ReadonlyArray<CatalogModel>): string {
  const bare = model.slice(model.lastIndexOf("/") + 1);
  const providerSlug = providerForModel(model, catalog).toLowerCase();
  const base = PROVIDER_COLORS[providerSlug];
  const rgb = base === undefined ? undefined : hexToRgb(base);
  if (!rgb) return hslToHex(hashOf(bare) % 360, 0.78, 0.66);
  // Deterministic lightness walk away from the provider color in 4 steps
  // (uses only the model name, so siblings stay stable and distinct).
  const variation = (hashOf(bare) % 4) - 1.5; // -1.5, -0.5, +0.5, +1.5
  const lightness = Math.min(0.72, Math.max(0.32, 0.52 + variation * 0.07));
  return hslToHex(rgbToHue(rgb), 0.72, lightness);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? [...raw].map((c) => `${c}${c}`).join("") : raw.slice(0, 6);
  return {
    r: Number.parseInt(full.slice(0, 2), 16) / 255,
    g: Number.parseInt(full.slice(2, 4), 16) / 255,
    b: Number.parseInt(full.slice(4, 6), 16) / 255,
  };
}

function rgbToHue({ r, g, b }: { r: number; g: number; b: number }): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const delta = max - min;
  if (max === r) return ((g - b) / delta + (g < b ? 6 : 0)) * 60;
  if (max === g) return ((b - r) / delta + 2) * 60;
  return ((r - g) / delta + 4) * 60;
}

/** Provider for an OpenCode model key, resolved through the kenari catalog. */
export function providerForModel(model: string, catalog: ReadonlyArray<CatalogModel>): string {
  const bare = model.slice(model.lastIndexOf("/") + 1);
  const entry =
    catalog.find((item) => item.id === bare) ??
    catalog.find((item) => item.id.startsWith(`${bare}-`) || bare.startsWith(`${item.id}-`));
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
  amazon: "ocku:provider/amazon",
  anthropic: "ocku:provider/anthropic",
  deepseek: "ocku:provider/deepseek",
  google: "ocku:provider/google",
  kenari: "ocku:kenari-bw",
  liquid: "ocku:provider/liquid",
  meta: "ocku:provider/meta",
  minimax: "ocku:provider/minimax",
  mistralai: "ocku:provider/mistralai",
  moonshotai: "ocku:provider/moonshotai",
  nvidia: "ocku:provider/nvidia",
  openai: "ocku:provider/openai",
  qwen: "ocku:provider/qwen",
  tencent: "ocku:provider/tencent",
  upstage: "ocku:provider/upstage",
  "x-ai": "ocku:provider/x-ai",
  xiaomi: "ocku:provider/xiaomi",
  "z-ai": "ocku:provider/z-ai",
} as const;

/** Provider icon name; falls back to the builtin archive glyph. */
export function providerIcon(provider: string): IconName {
  const slug = provider.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return PROVIDER_ICONS[slug] ?? "providers";
}

export function promoText(
  app: AppContext,
  model: CatalogModel,
): { readonly label: string; readonly onSale: boolean } {
  if (model.discountPct !== undefined) {
    return { label: app.t("catalog.onDiscount", { pct: model.discountPct }), onSale: true };
  }
  if (model.promoTeaser !== undefined) {
    return { label: model.promoTeaser, onSale: true };
  }
  return { label: "-", onSale: false };
}

/** Rich price: struck-through regular price followed by the charged price when discounted. */
export function priceRichItems(
  app: AppContext,
  currentPerM: number | undefined,
  originalPerM: number | undefined,
): UiRichItem[] {
  if (currentPerM === undefined) {
    return [{ text: "—", color: "text-weaker" }];
  }
  if (originalPerM !== undefined && originalPerM > currentPerM) {
    return [
      { text: app.money(originalPerM), color: "text-weaker", strike: true },
      " ",
      { text: app.money(currentPerM), color: "text-weak" },
    ];
  }
  return [{ text: app.money(currentPerM), color: "text-weak" }];
}

/** Cache read/write prices shown in the composer price tooltip. */
export function cachePriceContent(app: AppContext, model: CatalogModel): UiNode {
  return ui.col(
    { gap: SIZE.xs },
    [
      {
        label: app.t("toolbar.cacheRead"),
        current: model.pricing.cacheReadPerM,
        original: model.originalPricing?.cacheReadPerM,
      },
      {
        label: app.t("toolbar.cacheWrite"),
        current: model.pricing.cacheWritePerM,
        original: model.originalPricing?.cacheWritePerM,
      },
    ].map((row) =>
      ui.row({ align: "center", justify: "between", gap: SIZE.lg }, [
        ui.text(row.label, { size: TEXTSIZE.sm, color: "text-weak" }),
        ui.rich(priceRichItems(app, row.current, row.original), {
          size: TEXTSIZE.sm,
          tabular: true,
        }),
      ]),
    ),
  );
}
