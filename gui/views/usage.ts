import ui from "@opencode/ui";
import {
  contrastTextColor,
  controlBox,
  loadingState,
  modelColor,
  providerColor,
  providerForModel,
  providerIcon,
  readOption,
  SIZE,
  sectionCard,
  sectionTitle,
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
  UsagePoint,
  UsageSlice,
} from "../components/types";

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
const CHART_HEIGHT = 160;

interface ModelRowEntry extends ModelPoint {
  readonly model: string;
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
  const localId = entry.model.slice(entry.model.indexOf("/") + 1);
  const kenariModel =
    usage?.byModel.find((item) => item.model === entry.model || item.model === localId) ??
    usage?.byModel.find((item) => item.model.slice(item.model.lastIndexOf("/") + 1) === name);
  const catalogModel = catalog.find((item) => item.id === name);
  const rupiah = modelCostRp(entry, kenariModel, catalogModel);
  let costText: string;
  if (rupiah !== undefined) {
    costText = app.money(rupiah);
  } else if (rate > 0) {
    costText = app.money(entry.cost * rate);
  } else {
    costText = formatUsd(entry.cost, app.i18n);
  }
  return ui.row({ align: "center", gap: SIZE.sm }, [
    ui.box({
      w: SIZE.sm,
      h: "full",
      radius: SIZE.default,
      fill: accent,
    }),
    ui.col({ gap: SIZE["2xs"], py: SIZE.sm, grow: 1 }, [
      ui.row({ align: "center", justify: "between", gap: SIZE.default, w: "full", wrap: true }, [
        ui.tooltip({ grow: 1 }, [
          ui.text(name, {
            size: TEXTSIZE.lg,
            weight: "medium",
            color: "text-strong",
            truncate: true,
            w: "full",
            label: name,
          }),
          ui.text(name),
        ]),
        ui.text(`${costText} · ${share.toFixed(0)}%`, {
          size: TEXTSIZE.default,
          color: "text-weak",
          tabular: true,
          noWrap: true,
        }),
      ]),
      ui.row({ align: "center", justify: "between", gap: SIZE.default, w: "full", wrap: true }, [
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
          app.t("panel.tokens", {
            input: formatTokens(entry.input),
            output: formatTokens(entry.output),
            cache: formatTokens(entry.cache),
          }),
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
    return ui.box({
      h: SIZE["2xl"],
      w: "full",
      radius: SIZE.xs,
      clip: true,
      fill: "surface-1",
      shadow: "raised",
    });
  }
  return ui.box(
    {
      label: app.t("panel.usageBreakdown"),
      fill: "surface-1",
      pad: SIZE.sm,
      radius: SIZE.default,
      shadow: "raised",
    },
    [
      ui.row(
        {
          h: SIZE["2xl"],
          w: "full",
          radius: SIZE.xs,
          clip: true,
        },
        entries
          .filter((entry) => entry.tokens > 0)
          .map((entry) =>
            ui.box({
              key: entry.model,
              h: "full",
              help: entry.model.split("/")[1],
              w: `${(entry.tokens / total) * 100}%`,
              fill: ui.hex(modelColor(entry.model, catalog)),
            }),
          ),
      ),
    ],
  );
}

function chartBlock(
  app: AppContext,
  series: ReadonlyArray<UsagePoint> | undefined,
  range: PanelRange,
  metric: PanelMetric,
  values: ReadonlyArray<number>,
  color: HexColor | undefined,
  isEstimated: boolean,
  seriesFetchedAt: number,
): UiNode {
  if (series === undefined) {
    return loadingState(app, SIZE.xl, 160);
  }
  if (series.length === 0) {
    return ui.col(
      {
        align: "center",
        justify: "center",
        gap: SIZE.default,
        pad: SIZE.xl,
        w: "full",
        fill: "surface-1",
        radius: SIZE.default,
        shadow: "raised",
        minH: 160,
      },
      [ui.text(app.t("usage.noData"), { size: TEXTSIZE.default, color: "text-weak" })],
    );
  }
  const label = isEstimated ? app.t("panel.metric.estimated") : app.t(METRIC_KEYS[metric]);
  const notes: UiNode[] = [];
  if (isEstimated) {
    notes.push(
      ui.text(app.t("panel.metric.estimatedNote"), {
        size: TEXTSIZE.sm,
        color: "text-weak",
      }),
    );
  }
  const freshness = updatedLabel(app, seriesFetchedAt);
  if (freshness) {
    notes.push(
      ui.text(app.t("panel.metric.cached", { when: freshness }), {
        size: TEXTSIZE.sm,
        color: "text-weaker",
      }),
    );
  }
  return ui.box(
    { pad: SIZE.default, fill: "surface-1", radius: SIZE.default, shadow: "raised", minH: 160 },
    [
      ui.chart({
        // Keyed per range+metric so the host mounts a fresh native chart when
        // the bar count changes shape (e.g. 24 hourly → 7 daily bars).
        key: `ocku:panel-chart-${range}-${metric}`,
        mt: SIZE.xl,
        kind: "bar",
        labels: series.map((point) =>
          range !== "today" && point.at !== undefined
            ? app.i18n.Date(point.at, "monthDay")
            : point.label,
        ),
        series: [
          {
            name: app.t(METRIC_KEYS[metric]),
            values: [...values],
            ...(color === undefined ? {} : { color }),
          },
        ],
        height: CHART_HEIGHT,
        w: "full",
        label,
      }),
      ...notes,
    ],
  );
}

function statCard(label: string, value: string): UiNode {
  return ui.col(
    {
      gap: SIZE.default,
      grow: 1,
      pad: SIZE.default,
      fill: "surface-1",
      radius: SIZE.default,
      shadow: "raised",
    },
    [
      ui.text(label, { size: TEXTSIZE.default, color: "text-weak" }),
      ui.text(value, {
        size: TEXTSIZE["2xl"],
        weight: "semibold",
        color: "text-strong",
        textAlign: "end",
        tabular: true,
      }),
    ],
  );
}

export function renderUsage(view: View, app: AppContext): UiNode {
  const snapshot = app.snapshot();
  const t = app.t;
  if (!snapshot) {
    return loadingState(app, SIZE.xl, 160);
  }
  const range = app.uiState.panelRange;
  const slice = sliceForRange(snapshot, range);
  const metric = app.uiState.panelMetric;
  const usage = snapshot.usage[range];
  const usageMeta = snapshot.usageMeta?.[range];
  const series = snapshot.series[range];
  const parts: Array<ModelRowEntry> = Object.entries(slice.byModel)
    .map(([model, entry]) => ({ model, ...entry }))
    .filter((entry) => entry.model !== "unknown/unknown")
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
  let costText: string;
  if (usage) {
    costText = app.money(usage.catalogRp ?? usage.costRp);
  } else if (localEstimateRp > 0) {
    costText = app.money(localEstimateRp);
  } else if (rate > 0) {
    costText = app.money(slice.cost * rate);
  } else {
    costText = formatUsd(slice.cost, app.i18n);
  }

  const topModel = parts.length > 0 ? parts[0].model : undefined;
  const chartColor =
    topModel === undefined ? undefined : ui.hex(modelColor(topModel, snapshot.catalog));
  const usageFreshness = updatedLabel(app, usageMeta?.syncedAt);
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
    sectionCard([
      ui.row(
        {
          align: "center",
          justify: "between",
          gap: SIZE.default,
          w: "full",
          px: SIZE.xl,
          pt: SIZE.xl,
          pb: SIZE.default,
        },
        [
          sectionTitle(t("panel.usageBreakdown")),
          controlBox([
            ui.tooltip({}, [
              ui.select({
                key: "ocku:panel-range",
                value: range,
                options: PANEL_RANGES.map((value) => ({ value, label: t(RANGE_KEYS[value]) })),
                label: t("panel.range"),
                onChange: view.Handler((event) => {
                  const next = readOption(event.value, PANEL_RANGES);
                  if (next) {
                    app.uiState.panelRange = next;
                    app.fireUi();
                  }
                }),
              }),
              ui.text(t("panel.range")),
            ]),
          ]),
        ],
      ),
      ui.col(
        {
          px: SIZE.lg,
          gap: SIZE.default,
        },
        [
          ui.frame(
            {
              direction: "row",
              gap: SIZE.sm,
              wrap: true,
              w: "full",
              cols: PANEL_METRICS.length,
              fill: "surface-1",
              pad: SIZE.sm,
              radius: SIZE.default,
              shadow: "raised",
            },
            PANEL_METRICS.map((value) =>
              ui.button({
                key: `ocku:panel-metric-${value}`,
                text: t(METRIC_KEYS[value]),
                variant: metric === value ? "neutral" : "ghost",
                size: "small",
                onPress: () => {
                  app.uiState.panelMetric = value;
                  app.fireUi();
                },
              }),
            ),
          ),
          chartBlock(
            app,
            series,
            range,
            metric,
            chartValues,
            chartColor,
            chartEstimated,
            snapshot.seriesFetchedAt,
          ),
          ...(snapshot.errors.length > 0
            ? [
                ui.col({ gap: SIZE.xs, w: "full" }, [
                  ui.text(t("panel.errors.title"), {
                    size: TEXTSIZE.sm,
                    weight: "medium",
                    color: "status-warning",
                  }),
                  ...snapshot.errors.map((error) =>
                    ui.text(error, { size: TEXTSIZE.sm, color: "text-weak" }),
                  ),
                ]),
              ]
            : []),
          ui.row({ gap: SIZE.default, wrap: true, w: "full" }, [
            statCard(t("panel.stat.requests"), usage ? String(usage.requests) : "—"),
            statCard(
              usageMeta?.estimated ? t("panel.metric.estimated") : t("panel.stat.cost"),
              costText,
            ),
            statCard(t("panel.stat.tokens"), formatTokens(usage ? usage.tokens : slice.tokens)),
            statCard(t("panel.stat.cacheHit"), `${cacheHit}%`),
          ]),
          ...(usageFreshness
            ? [
                ui.text(
                  t(usageMeta?.estimated ? "panel.usage.estimatedNote" : "panel.usage.syncedNote", {
                    when: usageFreshness,
                  }),
                  { size: TEXTSIZE.sm, color: "text-weaker" },
                ),
              ]
            : []),
        ],
      ),
    ]),
  );

  const detail: UiNode[] = [
    ui.row(
      {
        align: "center",
        justify: "between",
        gap: SIZE.default,
        w: "full",
        px: SIZE.xl,
        pt: SIZE.xl,
        pb: SIZE.default,
      },
      [sectionTitle(t("panel.detail"))],
    ),
  ];
  const detailChild: UiNode[] = [modelUsageBar(app, parts, snapshot.catalog)];

  if (parts.length === 0) {
    detailChild.push(
      ui.col(
        {
          align: "center",
          justify: "center",
          gap: SIZE.lg,
          pad: SIZE.xl,
          minH: 160,
          radius: SIZE.default,
          fill: "surface-1",
          shadow: "raised",
        },
        [
          ui.icon("circle-exclamation", { color: "text-weak", size: TEXTSIZE["4xl"] }),
          ui.text(t("usage.noData"), { size: TEXTSIZE.default, color: "text-weak" }),
        ],
      ),
    );
  } else {
    const modelItems: UiNode[] = [];
    visible.forEach((entry, index) => {
      modelItems.push(
        ui.col({}, [
          modelRow(app, entry, slice.tokens, snapshot.catalog, usage),
          ...(index < visible.length - 1 ? [ui.divider({ w: "full" })] : []),
        ]),
      );
    });
    detailChild.push(
      ui.col(
        {
          gap: SIZE.lg,
          pad: SIZE.sm,
          minH: 160,
          radius: SIZE.default,
          fill: "surface-1",
          shadow: "raised",
        },
        modelItems,
      ),
    );
    if (rest > 0) {
      detailChild.push(
        ui.button({
          key: "ocku:panel-show-more",
          text: t("panel.showMore", { count: rest }),
          variant: "neutral",
          onPress: () => {
            app.uiState.expandedModels = true;
            app.fireUi();
          },
        }),
      );
    } else if (expanded && parts.length > MAX_COLLAPSED_MODELS) {
      detailChild.push(
        ui.button({
          key: "ocku:panel-show-less",
          text: t("panel.showLess"),
          variant: "neutral",
          onPress: () => {
            app.uiState.expandedModels = false;
            app.fireUi();
          },
        }),
      );
    }
  }

  children.push(
    sectionCard([
      ...detail,
      ui.col(
        {
          px: SIZE.lg,
          gap: SIZE.default,
        },
        detailChild,
      ),
    ]),
  );

  return ui.col({ gap: SIZE.default, w: "full" }, children);
}
