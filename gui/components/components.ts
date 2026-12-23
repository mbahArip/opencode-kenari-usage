import ui from "@opencode/ui";
import { formatElapsed } from "./format";
import type { AppContext } from "./state";
import type { PaceDetail, SnapshotPayload } from "./types";

export const KENARI_ICON = "ockq:kenari";
export const QUOTA_RING_ICON = "ockq:quota-ring";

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
  return ui.text(resetLabel(app, resetsAt), { size: 11, color: "text-weaker" });
}

const PROJECTED_CAP_PCT = 200;

function formatPctRange(low: number, high: number): string {
  if (low >= PROJECTED_CAP_PCT) return `${PROJECTED_CAP_PCT}+`;
  if (high > PROJECTED_CAP_PCT) return `${low}–${PROJECTED_CAP_PCT}+`;
  return low === high ? String(low) : `${low}–${high}`;
}

export interface PaceSummary {
  readonly text: string;
  readonly color: SemanticToken;
  readonly daily?: string;
}

export function paceDescription(
  app: AppContext,
  detail: PaceDetail,
  resetsAt: string | undefined,
): PaceSummary {
  let base: string;
  switch (detail.status) {
    case "insufficient-data":
      base = app.t("pace.insufficient");
      break;
    case "window-ended":
      base = app.t("pace.windowEnded");
      break;
    case "limit-reached": {
      const ms = resetsAt ? Date.parse(resetsAt) - app.now() : Number.NaN;
      const when =
        Number.isFinite(ms) && ms > 1000
          ? formatElapsed(ms, app.language())
          : app.t("duration.now");
      base = app.t("pace.limitReached", { when });
      break;
    }
    default: {
      const fallback = detail.projectedPct ?? detail.usedPct;
      const pct = formatPctRange(
        detail.projectedRange?.lowPct ?? fallback,
        detail.projectedRange?.highPct ?? fallback,
      );
      if (detail.status === "on-track") {
        base = app.t("pace.onTrack", { pct });
      } else if (detail.status === "tight") {
        base = app.t("pace.tight", { pct });
      } else {
        const range = detail.runOutRange;
        if (range) {
          const earliest = range.earliestBeforeReset;
          const latest = range.latestBeforeReset;
          if (latest === undefined) base = app.t("pace.willExceedMaybe", { pct, earliest });
          else if (latest !== earliest)
            base = app.t("pace.willExceedRange", { pct, latest, earliest });
          else
            base = detail.runOutBeforeReset
              ? app.t("pace.willExceed", { pct, when: detail.runOutBeforeReset })
              : app.t("pace.willExceedUnknown", { pct });
        } else {
          base = detail.runOutBeforeReset
            ? app.t("pace.willExceed", { pct, when: detail.runOutBeforeReset })
            : app.t("pace.willExceedUnknown", { pct });
        }
      }
    }
  }
  const text =
    detail.stale && detail.status !== "window-ended"
      ? app.t("pace.withStale", { text: base, stale: app.t("pace.stale") })
      : base;
  const color: SemanticToken =
    detail.status === "on-track"
      ? "status-success"
      : detail.status === "tight"
        ? "status-warning"
        : detail.status === "will-exceed" || detail.status === "limit-reached"
          ? "status-danger"
          : "text-weaker";
  const daily =
    (detail.status === "tight" || detail.status === "will-exceed") &&
    detail.safeDailyPct !== undefined &&
    detail.currentDailyPct !== undefined
      ? app.t("pace.daily", {
          safe: String(detail.safeDailyPct),
          current: String(detail.currentDailyPct),
        })
      : undefined;
  return { text, color, ...(daily === undefined ? {} : { daily }) };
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
