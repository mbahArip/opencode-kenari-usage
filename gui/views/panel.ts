import ui from "@opencode/ui";
import {
  contrastTextColor,
  Header,
  modelColor,
  providerColor,
  providerForModel,
  providerIcon,
  SIZE,
  TEXTSIZE,
} from "../components/components";
import { modelCostRp } from "../components/cost";
import { formatTokens, formatUsd } from "../components/format";
import type { MessageKey } from "../components/i18n";
import {
  type AppContext,
  type PanelMetric,
  type PanelRange,
  updatedLabel,
} from "../components/state";
import type {
  CatalogModel,
  ModelPoint,
  SnapshotPayload,
  UsageBlock,
  UsageSlice,
} from "../components/types";
import { renderCatalog } from "./catalog";

const PANEL_RANGES: ReadonlyArray<PanelRange> = ["today", "7d", "30d"];
const RANGE_KEYS: Record<PanelRange, MessageKey> = {
  today: "range.today",
  "7d": "range.7d",
  "30d": "range.30d",
};
const PANEL_METRICS: ReadonlyArray<PanelMetric> = ["requests", "cost"];
const METRIC_KEYS: Record<PanelMetric, MessageKey> = {
  requests: "panel.metric.requests",
  cost: "panel.metric.cost",
};
const MAX_COLLAPSED_MODELS = 15;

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

function modelRow(
  app: AppContext,
  entry: ModelRowEntry,
  totalTokens: number,
  catalog: ReadonlyArray<CatalogModel>,
  usage: UsageBlock | undefined,
): UiNode {
  const name = entry.model.slice(entry.model.lastIndexOf("/") + 1);
  const provider = providerForModel(entry.model, catalog);
  const share = totalTokens > 0 ? (entry.tokens / totalTokens) * 100 : 0;
  const accent = ui.hex(modelColor(entry.model, catalog));
  const background = ui.hex(providerColor(provider));
  const foreground = ui.hex(contrastTextColor(providerColor(provider)));
  const rate = app.usdIdrRate();
  const kenariModel = usage?.byModel.find((item) => item.model === name);
  const catalogModel = catalog.find((item) => item.id === name);
  const rupiah = modelCostRp(entry, kenariModel, catalogModel);
  const costText =
    rupiah !== undefined
      ? app.money(rupiah)
      : rate > 0
        ? app.money(entry.cost * rate)
        : formatUsd(entry.cost, app.i18n);
  return ui.row({ align: "center", gap: SIZE.sm }, [
    ui.box({
      w: SIZE.sm,
      h: "full",
      radius: SIZE.default,
      fill: accent,
    }),
    ui.col({ gap: SIZE["2xs"], py: SIZE.sm, grow: 1 }, [
      ui.row({ align: "center", justify: "between", gap: SIZE.default, w: "full" }, [
        ui.text(name, {
          size: TEXTSIZE.lg,
          weight: "medium",
          color: "text-strong",
          truncate: true,
          grow: 1,
          label: name,
          help: name,
        }),
        ui.text(`${costText} · ${share.toFixed(0)}%`, {
          size: TEXTSIZE.default,
          color: "text-weak",
          tabular: true,
          noWrap: true,
        }),
      ]),
      ui.row({ align: "center", justify: "between", gap: SIZE.default, w: "full" }, [
        ui.box(
          {
            px: SIZE.sm,
            py: SIZE.xs,
            align: "center",
            gap: SIZE.xs,
            radius: SIZE.xs,
            fill: background,
          },
          [
            ui.icon(providerIcon(provider), {
              size: TEXTSIZE.default,
              color: foreground,
            }),
            ui.text(provider, {
              size: TEXTSIZE.default,
              weight: "semibold",
              color: foreground,
            }),
          ],
        ),
        ui.text(
          `${formatTokens(entry.input)} in · ${formatTokens(entry.output)} out · ${formatTokens(entry.cache)} cache`,
          { size: TEXTSIZE.default, color: "text-weaker", truncate: true },
        ),
      ]),
    ]),
  ]);
}

function modelUsageBar(
  app: AppContext,
  entries: ReadonlyArray<ModelRowEntry>,
  catalog: ReadonlyArray<CatalogModel>,
): UiNode {
  const total = entries.reduce((sum, entry) => sum + entry.tokens, 0);
  if (total <= 0) {
    return ui.box({ h: 8, w: "full", radius: 4, fill: "surface-3" });
  }
  return ui.row(
    {
      h: SIZE.default,
      w: "full",
      radius: SIZE.default,
      clip: true,
      fill: "surface-3",
      label: app.t("panel.usageBreakdown"),
      my: SIZE.lg,
    },
    entries
      .filter((entry) => entry.tokens > 0)
      .map((entry) =>
        ui.box({
          key: entry.model,
          h: "full",
          w: `${(entry.tokens / total) * 100}%`,
          fill: ui.hex(modelColor(entry.model, catalog)),
        }),
      ),
  );
}

function statCard(label: string, value: string): UiNode {
  return ui.col(
    {
      gap: SIZE.default,
      grow: 1,
      pad: SIZE.default,
      fill: "surface-2",
      radius: SIZE.default,
      shadow: "raised",
    },
    [
      ui.text(label, { size: TEXTSIZE.sm, color: "text-weak" }),
      ui.text(value, {
        size: TEXTSIZE["2xl"],
        weight: "semibold",
        color: "text-strong",
        tabular: true,
      }),
    ],
  );
}

function renderUsage(view: View, app: AppContext): UiNode {
  const snapshot = app.snapshot();
  const t = app.t;
  if (!snapshot) {
    return ui.col(
      {
        align: "center",
        justify: "center",
        gap: SIZE.default,
        py: SIZE["3xl"],
        px: SIZE.default,
        w: "full",
      },
      [ui.loader(), ui.text(app.t("loading"), { size: 12, color: "text-weak" })],
    );
  }
  const range = app.uiState.panelRange;
  const slice = sliceForRange(snapshot, range);
  const metric = app.uiState.panelMetric;
  const usage = snapshot.usage[range];
  const series = snapshot.series[range];
  const parts: Array<ModelRowEntry> = Object.entries(slice.byModel)
    .map(([model, entry]) => ({ model, ...entry }))
    .sort((a, b) => b.tokens - a.tokens);
  const expanded = app.uiState.expandedModels;
  const visible = expanded ? parts : parts.slice(0, MAX_COLLAPSED_MODELS);
  const rest = parts.length - visible.length;

  const children: UiNode[] = [];

  const cacheInput = usage ? usage.input : slice.input;
  const cached = usage ? usage.cached : slice.cache;
  const cacheHit = cacheInput > 0 ? Math.round((cached / cacheInput) * 100) : 0;
  const rate = app.usdIdrRate();
  const localEstimateRp = parts.reduce((sum, part) => {
    const bare = part.model.slice(part.model.lastIndexOf("/") + 1);
    const catalogModel = snapshot.catalog.find((item) => item.id === bare);
    return sum + Math.max(0, modelCostRp(part, undefined, catalogModel) ?? 0);
  }, 0);
  const costText = usage
    ? app.money(usage.catalogRp ?? usage.costRp)
    : localEstimateRp > 0
      ? app.money(localEstimateRp)
      : rate > 0
        ? app.money(slice.cost * rate)
        : formatUsd(slice.cost, app.i18n);

  const topModel = parts.length > 0 ? parts[0].model : undefined;
  const chartColor =
    topModel === undefined ? undefined : ui.hex(modelColor(topModel, snapshot.catalog));
  let chartValues: ReadonlyArray<number> = [];
  let chartEstimated = false;
  if (series !== undefined) {
    if (metric === "requests") {
      chartValues = series.map((point) => point.requests);
    } else {
      const direct = series.map((point) => point.catalogRp ?? point.costRp);
      const totalRequests = series.reduce((sum, point) => sum + point.requests, 0);
      const rangeCatalog = usage?.catalogRp ?? 0;
      if (direct.some((value) => value > 0) || rangeCatalog <= 0 || totalRequests <= 0) {
        chartValues = direct;
      } else {
        chartValues = series.map((point) => (point.requests / totalRequests) * rangeCatalog);
        chartEstimated = true;
      }
    }
  }

  children.push(
    ui.col(
      {
        pad: SIZE.lg,
        radius: SIZE.default,
        fill: "surface-1",
        shadow: "raised",
        raise: true,
        gap: SIZE.default,
      },
      [
        ui.row({ align: "center", justify: "between", gap: SIZE.default, w: "full" }, [
          ui.text(t("panel.usageBreakdown"), {
            size: TEXTSIZE.xl,
            weight: "semibold",
            color: "text-strong",
          }),
          ui.select({
            key: "ockq:breakdown-range",
            value: range,
            options: PANEL_RANGES.map((value) => ({ value, label: t(RANGE_KEYS[value]) })),
            label: t("panel.range"),
            help: t("panel.range"),
            onChange: view.Handler((event) => {
              const next = readPanelRange(event.value);
              if (next) {
                app.uiState.panelRange = next;
                app.fireUi();
              }
            }),
          }),
        ]),
        ui.frame(
          {
            direction: "row",
            gap: SIZE.sm,
            w: "full",
            cols: PANEL_METRICS.length,
            fill: "bg-base",
            pad: SIZE.sm,
            radius: SIZE.lg,
            border: "border-base",
          },
          PANEL_METRICS.map((value) =>
            ui.button({
              key: `ockq:metric-${value}`,
              text: t(METRIC_KEYS[value]),
              variant: metric === value ? "neutral" : "ghost",
              onPress: () => {
                app.uiState.panelMetric = value;
                app.fireUi();
              },
            }),
          ),
        ),
        series === undefined
          ? ui.col(
              { align: "center", justify: "center", gap: SIZE.default, pad: SIZE.xl, w: "full" },
              [ui.loader(), ui.text(t("loading"), { size: TEXTSIZE.default, color: "text-weak" })],
            )
          : series.length > 0
            ? ui.box(
                { pad: SIZE.lg, fill: "bg-base", radius: SIZE.default, border: "border-base" },
                [
                  ui.chart({
                    mt: SIZE.lg,
                    kind: "bar",
                    labels: series.map((point) => point.label),
                    series: [
                      {
                        name: t(METRIC_KEYS[metric]),
                        values: [...chartValues],
                        ...(chartColor === undefined ? {} : { color: chartColor }),
                      },
                    ],
                    height: 160,
                    w: "full",
                    label: chartEstimated ? t("panel.metric.estimated") : t(METRIC_KEYS[metric]),
                  }),
                  ...(chartEstimated
                    ? [
                        ui.text(t("panel.metric.estimatedNote"), {
                          size: TEXTSIZE.sm,
                          color: "text-weak",
                        }),
                      ]
                    : []),
                ],
              )
            : ui.col(
                { align: "center", justify: "center", gap: SIZE.default, pad: SIZE.xl, w: "full" },
                [ui.text(t("usage.noData"), { size: TEXTSIZE.default, color: "text-weak" })],
              ),
        ui.row({ gap: SIZE.default, wrap: true, w: "full", cols: 4 }, [
          statCard(t("panel.stat.requests"), usage ? String(usage.requests) : "—"),
          statCard(t("panel.stat.cost"), costText),
          statCard(t("panel.stat.tokens"), formatTokens(usage ? usage.tokens : slice.tokens)),
          statCard(t("panel.stat.cacheHit"), `${cacheHit}%`),
        ]),
      ],
    ),
  );

  const detail: UiNode[] = [
    ui.text(t("panel.detail"), {
      size: TEXTSIZE.xl,
      weight: "semibold",
      color: "text-strong",
    }),
    modelUsageBar(app, parts, snapshot.catalog),
  ];

  if (parts.length === 0) {
    detail.push(
      ui.col({ align: "center", justify: "center", gap: SIZE.lg, pad: SIZE.xl }, [
        ui.icon("circle-exclamation", { color: "text-weak", size: TEXTSIZE["4xl"] }),
        ui.text(t("usage.noData"), { size: TEXTSIZE.default, color: "text-weak" }),
      ]),
    );
  } else {
    // detail.push(ui.divider({ w: "full" }));
    visible.forEach((entry, index) => {
      detail.push(modelRow(app, entry, slice.tokens, snapshot.catalog, usage));
      if (index < visible.length - 1) detail.push(ui.divider({ w: "full" }));
    });
    if (rest > 0) {
      detail.push(
        ui.button({
          text: t("panel.showMore", { count: rest }),
          variant: "neutral",
          size: "small",
          mt: SIZE.default,
          onPress: () => {
            app.uiState.expandedModels = true;
            app.fireUi();
          },
        }),
      );
    } else if (expanded && parts.length > MAX_COLLAPSED_MODELS) {
      detail.push(
        ui.button({
          text: t("panel.showLess"),
          variant: "neutral",
          size: "small",
          mt: SIZE.default,
          onPress: () => {
            app.uiState.expandedModels = false;
            app.fireUi();
          },
        }),
      );
    }
  }

  children.push(
    ui.col(
      {
        pad: SIZE.lg,
        radius: SIZE.default,
        fill: "surface-1",
        shadow: "raised",
        raise: true,
        gap: SIZE.default,
      },
      detail,
    ),
  );

  return ui.col({ gap: SIZE["2xl"], w: "full" }, children);
}

export function renderPanel(view: View, app: AppContext): UiNode {
  const snapshot = app.snapshot();
  const t = app.t;
  const tab = app.uiState.panelTab;

  const header = ui.row(
    {
      align: "center",
      gap: SIZE.default,
      w: "full",
      justify: "between",
    },
    [
      Header(app),
      ui.row({ align: "center", gap: SIZE.default }, [
        ui.text(snapshot ? updatedLabel(app, snapshot.fetchedAt) : t("loading"), {
          size: TEXTSIZE.sm,
          color: "text-weak",
        }),
        ui.iconButton({
          icon: "refresh",
          label: t("action.refresh"),
          help: t("action.refresh"),
          onPress: () => app.refresh(),
        }),
      ]),
    ],
  );

  const tabs = ui.frame({}, [
    ui.row(
      {
        px: SIZE.default,
        w: "full",
      },
      [
        ui.frame(
          {
            grow: 1,
            direction: "row",
            px: SIZE.lg,
            py: SIZE.xs,
            radius: SIZE.default,
            fill: "surface-1",
            shadow: "raised",
            raise: true,
            gap: SIZE.default,
          },
          [
            ui.frame(
              {
                direction: "row",
                gap: SIZE.sm,
                w: "full",
                cols: 2,
                fill: "bg-base",
                pad: SIZE.sm,
                radius: SIZE.lg,
                border: "border-base",
              },
              [
                ui.button({
                  key: "ockq:panel-usage",
                  text: t("panel.tab.usage"),
                  variant: tab === "usage" ? "neutral" : "ghost",
                  size: "small",
                  onPress: () => {
                    app.uiState.panelTab = "usage";
                    app.fireUi();
                  },
                }),
                ui.button({
                  key: "ockq:panel-models",
                  text: t("panel.tab.models"),
                  variant: tab === "models" ? "neutral" : "ghost",
                  size: "small",
                  onPress: () => {
                    app.uiState.panelTab = "models";
                    app.fireUi();
                  },
                }),
              ],
            ),
          ],
        ),
      ],
    ),
  ]);

  return ui.col(
    {
      w: "full",
      h: "full",
    },
    [
      ui.col(
        {
          px: SIZE.lg,
          py: SIZE.default,
          gap: SIZE.default,
        },
        [header, tabs],
      ),
      ui.divider(),
      ui.col(
        {
          gap: SIZE.xl,
          w: "full",
          h: "full",
          pad: SIZE["2xl"],
          scrollY: true,
          fill: "bg-base",
        },
        [tab === "usage" ? renderUsage(view, app) : renderCatalog(view, app)],
      ),
    ],
  );
}
