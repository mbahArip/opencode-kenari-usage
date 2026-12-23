import ui from "@opencode/ui";
import { kenariImage, providerColor, splitModelKey } from "../components/components";
import { formatTokens, formatUsd } from "../components/format";
import type { MessageKey } from "../components/i18n";
import { type AppContext, type PanelRange, updatedLabel } from "../components/state";
import type { ModelPoint, SnapshotPayload, UsageSlice } from "../components/types";
import { renderCatalog } from "./catalog";

const PANEL_RANGES: ReadonlyArray<PanelRange> = ["today", "7d", "30d"];
const RANGE_KEYS: Record<PanelRange, MessageKey> = {
  today: "range.today",
  "7d": "range.7d",
  "30d": "range.30d",
};
const MAX_COLLAPSED_MODELS = 8;

interface ModelRowEntry extends ModelPoint {
  readonly model: string;
}

function readPanelRange(value: string | undefined): PanelRange | undefined {
  return PANEL_RANGES.find((item) => item === value);
}

function sliceForRange(snapshot: SnapshotPayload, range: PanelRange): UsageSlice {
  if (range === "today") return snapshot.localUsage.today;
  if (range === "7d") return snapshot.localUsage.last7d;
  return snapshot.localUsage.last30d;
}

function providerBar(app: AppContext, slice: UsageSlice): UiNode {
  const byProvider = new Map<string, number>();
  for (const [key, point] of Object.entries(slice.byModel)) {
    const { provider } = splitModelKey(key);
    byProvider.set(provider, (byProvider.get(provider) ?? 0) + point.tokens);
  }
  const entries = [...byProvider.entries()].filter(([, tokens]) => tokens > 0);
  const total = entries.reduce((sum, [, tokens]) => sum + tokens, 0);
  if (total <= 0) {
    return ui.box({ h: 8, w: "full", radius: 4, fill: "surface-3" });
  }
  return ui.row(
    { h: 8, w: "full", radius: 4, clip: true, fill: "surface-3", label: app.t("panel.combined") },
    entries.map(([provider, tokens]) =>
      ui.box({
        key: provider,
        h: "full",
        w: `${(tokens / total) * 100}%`,
        fill: ui.hex(providerColor(provider)),
      }),
    ),
  );
}

function modelRow(app: AppContext, entry: ModelRowEntry, totalTokens: number): UiNode {
  const { provider, name } = splitModelKey(entry.model);
  const share = totalTokens > 0 ? (entry.tokens / totalTokens) * 100 : 0;
  return ui.col({ gap: 3, py: 6, w: "full" }, [
    ui.row({ align: "center", justify: "between", gap: 8, w: "full" }, [
      ui.text(name, {
        size: 12,
        color: "text-strong",
        truncate: true,
        grow: 1,
        label: name,
        help: name,
      }),
      ui.text(`${formatUsd(entry.cost, app.i18n)} · ${share.toFixed(0)}%`, {
        size: 11,
        color: "text-weak",
        tabular: true,
        noWrap: true,
      }),
    ]),
    ui.row({ align: "center", gap: 6, w: "full" }, [
      ui.badge({ text: provider, variant: "subtle" }),
      ui.text(
        `${formatTokens(entry.input)} in · ${formatTokens(entry.output)} out · ${formatTokens(entry.cache)} cache`,
        { size: 11, color: "text-weaker", truncate: true },
      ),
    ]),
  ]);
}

function statCard(label: string, value: string, hint?: string): UiNode {
  return ui.col(
    {
      gap: 1,
      grow: 1,
      minW: 96,
      pad: 9,
      radius: 8,
      fill: "surface-1",
      border: "border-weak",
    },
    [
      ui.text(label, { size: 10, color: "text-weaker" }),
      ui.text(value, { size: 15, weight: "semibold", color: "text-strong", tabular: true }),
      ...(hint === undefined ? [] : [ui.text(hint, { size: 10, color: "text-weaker" })]),
    ],
  );
}

function renderUsage(view: View, app: AppContext): UiNode {
  const snapshot = app.snapshot();
  const t = app.t;
  if (!snapshot) {
    return ui.row({ align: "center", gap: 8 }, [
      ui.loader(),
      ui.text(t("loading"), { size: 12, color: "text-weak" }),
    ]);
  }
  const range = app.uiState.panelRange;
  const slice = sliceForRange(snapshot, range);
  const parts: Array<ModelRowEntry> = Object.entries(slice.byModel)
    .map(([model, entry]) => ({ model, ...entry }))
    .sort((a, b) => b.tokens - a.tokens);
  const expanded = app.uiState.expandedModels;
  const visible = expanded ? parts : parts.slice(0, MAX_COLLAPSED_MODELS);
  const rest = parts.length - visible.length;

  const children: UiNode[] = [];

  children.push(
    ui.row({ align: "center", gap: 8, w: "full" }, [
      ui.text(t("panel.combined"), { size: 12, weight: "semibold", color: "text-strong", grow: 1 }),
      ui.select({
        value: range,
        options: PANEL_RANGES.map((value) => ({ value, label: t(RANGE_KEYS[value]) })),
        label: t("panel.range"),
        help: t("panel.range"),
        w: 112,
        onChange: view.Handler((event) => {
          const next = readPanelRange(event.value);
          if (next) {
            app.uiState.panelRange = next;
            app.fireUi();
          }
        }),
      }),
    ]),
  );

  const cacheHit = slice.input > 0 ? Math.round((slice.cache / slice.input) * 100) : 0;
  children.push(
    ui.row({ gap: 8, wrap: true, w: "full" }, [
      statCard(t("panel.stat.sessions"), String(slice.sessions)),
      statCard(t("panel.stat.cost"), formatUsd(slice.cost, app.i18n)),
      statCard(t("panel.stat.tokens"), formatTokens(slice.tokens)),
      statCard(t("panel.stat.input"), formatTokens(slice.input)),
      statCard(t("panel.stat.output"), formatTokens(slice.output)),
      statCard(t("panel.stat.cacheHit"), `${cacheHit}%`, formatTokens(slice.cache)),
    ]),
  );
  children.push(providerBar(app, slice));

  if (parts.length === 0) {
    children.push(ui.text(t("usage.noData"), { size: 12, color: "text-weak" }));
  } else {
    children.push(ui.divider({ w: "full" }));
    visible.forEach((entry, index) => {
      children.push(modelRow(app, entry, slice.tokens));
      if (index < visible.length - 1) children.push(ui.divider({ w: "full" }));
    });
    if (rest > 0) {
      children.push(
        ui.button({
          text: t("panel.showMore", { count: rest }),
          variant: "neutral",
          size: "small",
          onPress: () => {
            app.uiState.expandedModels = true;
            app.fireUi();
          },
        }),
      );
    } else if (expanded && parts.length > MAX_COLLAPSED_MODELS) {
      children.push(
        ui.button({
          text: t("panel.showLess"),
          variant: "neutral",
          size: "small",
          onPress: () => {
            app.uiState.expandedModels = false;
            app.fireUi();
          },
        }),
      );
    }
  }

  return ui.col({ gap: 8, w: "full" }, children);
}

export function renderPanel(view: View, app: AppContext): UiNode {
  const snapshot = app.snapshot();
  const t = app.t;
  const tab = app.uiState.panelTab;

  const header = ui.row({ align: "center", gap: 8, w: "full" }, [
    kenariImage(20),
    ui.col({ gap: 0, grow: 1 }, [
      ui.text(t("panel.title"), { size: 14, weight: "semibold", color: "text-strong" }),
      ui.text(snapshot ? updatedLabel(app, snapshot.fetchedAt) : t("loading"), {
        size: 10,
        color: "text-weaker",
      }),
    ]),
    ui.iconButton({
      icon: "refresh",
      label: t("action.refresh"),
      help: t("action.refresh"),
      variant: "ghost",
      size: "small",
      onPress: () => app.refresh(),
    }),
  ]);

  const tabs = ui.tabs({
    items: [
      { id: "usage", label: t("panel.tab.usage"), icon: "window-analytics" },
      { id: "models", label: t("panel.tab.models"), icon: "models" },
    ],
    value: tab,
    variant: "pill",
    size: "small",
    onChange: view.Handler((event) => {
      if (event.value === "usage" || event.value === "models") {
        app.uiState.panelTab = event.value;
        app.fireUi();
      }
    }),
  });

  return ui.col({ gap: 10, pad: 12, w: "full", h: "full", scrollY: true }, [
    header,
    tabs,
    tab === "usage" ? renderUsage(view, app) : renderCatalog(view, app),
  ]);
}
