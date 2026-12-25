import ui from "@opencode/ui";
import {
  loadingState,
  providerIcon,
  readOption,
  SIZE,
  sectionCard,
  sectionTitle,
  TEXTSIZE,
} from "../components/components";
import { formatContext } from "../components/format";
import type { MessageKey } from "../components/i18n";
import type {
  AppContext,
  CatalogColumn,
  CatalogSort,
  CatalogSortDir,
  CatalogView,
} from "../components/state";
import type { CatalogModel } from "../components/types";

const SORT_COLUMNS: ReadonlyArray<CatalogColumn> = [
  "rank",
  "model",
  "input",
  "output",
  "context",
  "promo",
];
const SORT_DIRS: ReadonlyArray<CatalogSortDir> = ["asc", "desc"];

const SORT_KEYS: Record<CatalogColumn, MessageKey> = {
  rank: "catalog.col.rank",
  model: "catalog.col.model",
  input: "catalog.col.input",
  output: "catalog.col.output",
  context: "catalog.col.context",
  promo: "catalog.col.promo",
};

function sortValue(model: CatalogModel, column: CatalogColumn): string | number {
  switch (column) {
    case "rank":
      return model.rank;
    case "model":
      return model.name;
    case "input":
      return model.pricing.inputPerM;
    case "output":
      return model.pricing.outputPerM;
    case "context":
      return model.contextLength ?? 0;
    case "promo":
      return model.discountPct ?? 0;
  }
}

function sortModels(
  models: ReadonlyArray<CatalogModel>,
  sort: CatalogSort,
  language: "en" | "id",
): Array<CatalogModel> {
  const list = [...models];
  const direction = sort.direction === "asc" ? 1 : -1;
  list.sort((a, b) => {
    const left = sortValue(a, sort.column);
    const right = sortValue(b, sort.column);
    if (typeof left === "string" && typeof right === "string") {
      const locale = language === "id" ? "id-ID" : "en-US";
      return left.localeCompare(right, locale) * direction;
    }
    const diff = Number(left) - Number(right);
    if (diff !== 0) {
      return diff * direction;
    }
    return a.rank - b.rank;
  });
  return list;
}

function promoText(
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

function selectModel(app: AppContext, models: ReadonlyArray<CatalogModel>, id: string): void {
  const model = models.find((entry) => entry.id === id);
  if (!model) {
    app.toast.Error(app.t("catalog.failedSelect", { id }));
    return;
  }
  app.composer.SetModel("kenari", model.id, "default");
  app.fireUi();
}

function viewButton(app: AppContext, target: CatalogView, current: CatalogView): UiNode {
  const label = app.t(target === "table" ? "catalog.view.table" : "catalog.view.rows");
  return ui.button({
    key: `ockq:panel-view-${target}`,
    text: label,
    variant: current === target ? "neutral" : "ghost",
    size: "small",
    onPress: () => {
      app.uiState.catalogView = target;
      app.fireUi();
    },
  });
}

function modelListRow(app: AppContext, model: CatalogModel): UiNode {
  const promo = promoText(app, model);
  const badges: UiNode[] = [];
  if (model.free) {
    badges.push(ui.badge({ text: app.t("catalog.badge.free"), variant: "success" }));
  } else if (model.included) {
    badges.push(ui.badge({ text: app.t("catalog.badge.included"), variant: "accent" }));
  }
  if (promo.onSale) {
    badges.push(ui.badge({ text: promo.label, variant: "warning" }));
  }
  return ui.box(
    {
      label: model.name,
      cursor: "pointer",
      hover: "surface-hover",
      radius: SIZE.default,
      px: SIZE.default,
      py: SIZE.sm,
      onPress: () => selectModel(app, [model], model.id),
    },
    [
      ui.col({ gap: SIZE.xs, w: "full" }, [
        ui.row({ align: "center", gap: SIZE.sm, w: "full" }, [
          ui.icon(providerIcon(model.provider), { size: TEXTSIZE.lg }),
          ui.text(model.name, {
            size: TEXTSIZE.lg,
            weight: "medium",
            color: "text-strong",
            truncate: true,
            grow: 1,
          }),
          ...badges,
        ]),
        ui.text(
          `${app.money(model.pricing.inputPerM)} in · ${app.money(model.pricing.outputPerM)} out · ${formatContext(model.contextLength)} ctx`,
          { size: TEXTSIZE.default, color: "text-weaker", truncate: true },
        ),
      ]),
    ],
  );
}

export function renderCatalog(view: View, app: AppContext): UiNode {
  const snapshot = app.snapshot();
  const t = app.t;
  if (!snapshot) {
    return loadingState(app, SIZE["3xl"]);
  }
  const allModels = snapshot.catalog;
  const sort = app.uiState.catalogSort;
  const catalogView = app.uiState.catalogView;
  const query = app.searchEditor.Text().trim().toLowerCase();
  const filtered = allModels.filter(
    (model) =>
      query === "" || `${model.name} ${model.id} ${model.provider}`.toLowerCase().includes(query),
  );
  const visible = sortModels(filtered, sort, app.language());

  const children: UiNode[] = [];

  children.push(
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
        sectionTitle(t("catalog.title")),
        ui.button({
          key: "ockq:panel-sync",
          text: app.isUpdatingModels() ? t("catalog.syncBusy") : t("catalog.sync"),
          icon: "arrow-up-right",
          variant: "neutral",
          size: "small",
          loading: app.isUpdatingModels(),
          onPress: view.Handler(() => app.updateModels()),
        }),
      ],
    ),
  );

  children.push(
    ui.row({ gap: SIZE.sm, wrap: true, align: "center", w: "full", cols: 4 }, [
      ui.badge({
        text: t("catalog.summary.total", { count: allModels.length }),
        variant: "neutral",
        standard: true,
      }),
      ui.badge({
        text: t("catalog.summary.included", {
          count: allModels.filter((model) => model.included).length,
        }),
        variant: "accent",
        standard: true,
      }),
      ui.badge({
        text: t("catalog.summary.free", { count: allModels.filter((model) => model.free).length }),
        variant: "success",
        standard: true,
      }),
      ui.badge({
        text: t("catalog.summary.promo", {
          count: allModels.filter(
            (model) => model.discountPct !== undefined || model.promoTeaser !== undefined,
          ).length,
        }),
        variant: "warning",
        standard: true,
      }),
    ]),
  );

  children.push(
    ui.field({
      key: "ockq:panel-search",
      editor: app.searchEditor,
      placeholder: t("catalog.searchPlaceholder"),
      icon: "magnifying-glass",
      clearable: true,
      size: "large",
      w: "full",
      label: t("catalog.search"),
      disabled: allModels.length === 0 || !snapshot.ready,
    }),
  );

  if (allModels.length === 0) {
    children.push(
      snapshot.ready
        ? ui.col(
            { align: "center", justify: "center", gap: SIZE.default, pad: SIZE.xl, w: "full" },
            [
              ui.icon("circle-exclamation"),
              ui.text(t("catalog.empty"), { size: TEXTSIZE.default, color: "text-weak" }),
            ],
          )
        : loadingState(app),
    );
    return ui.col({ gap: SIZE["2xl"], w: "full" }, [sectionCard(children)]);
  }

  if (visible.length === 0) {
    children.push(
      ui.col({ align: "center", justify: "center", gap: SIZE.default, pad: SIZE.xl, w: "full" }, [
        ui.icon("circle-exclamation"),
        ui.text(t("catalog.noMatch"), { size: TEXTSIZE.default, color: "text-weak" }),
      ]),
    );
    return ui.col({ gap: SIZE["2xl"], w: "full" }, [sectionCard(children)]);
  }

  children.push(
    ui.row({ align: "center", justify: "between", gap: SIZE.default, w: "full" }, [
      ui.row({ align: "center", gap: SIZE.sm }, [
        viewButton(app, "table", catalogView),
        viewButton(app, "rows", catalogView),
      ]),
      ui.text(t("catalog.count", { count: visible.length }), {
        size: TEXTSIZE.default,
        color: "text-weak",
        tabular: true,
      }),
    ]),
  );

  if (catalogView === "rows") {
    children.push(
      ui.box({ scrollY: true, maxH: 512, w: "full" }, [
        ui.col(
          { gap: SIZE.xs, w: "full" },
          visible.map((model) => modelListRow(app, model)),
        ),
      ]),
    );
    return ui.col({ gap: SIZE.default, w: "full" }, [sectionCard(children)]);
  }

  const rows = visible.map((model) => {
    const promo = promoText(app, model);
    return {
      id: model.id,
      rank: String(model.rank),
      model: model.name,
      provider: model.provider,
      input: app.money(model.pricing.inputPerM),
      output: app.money(model.pricing.outputPerM),
      context: formatContext(model.contextLength),
      promo: promo.label,
    };
  });

  const columns: UiTableColumn[] = [
    {
      key: "rank",
      title: t(SORT_KEYS.rank),
      width: 32,
      align: "center",
      mono: true,
      sortable: true,
    },
    {
      key: "model",
      title: t(SORT_KEYS.model),
      width: "full",
      minW: 160,
      sortable: true,
      align: "start",
    },
    {
      key: "input",
      title: t(SORT_KEYS.input),
      width: 128,
      minW: 96,
      align: "end",
      mono: true,
      sortable: true,
    },
    {
      key: "output",
      title: t(SORT_KEYS.output),
      width: 128,
      minW: 96,
      align: "end",
      mono: true,
      sortable: true,
    },
    {
      key: "context",
      title: t(SORT_KEYS.context),
      width: 72,
      minW: 72,
      align: "end",
      mono: true,
      sortable: true,
    },
    {
      key: "promo",
      title: t(SORT_KEYS.promo),
      width: 72,
      minW: 72,
      align: "center",
      sortable: true,
    },
  ];

  children.push(
    ui.box({ scrollY: true, scrollX: true, maxH: 512, w: "full" }, [
      ui.table({
        key: "ockq:panel-table",
        columns,
        rows,
        rowKey: "id",
        sortKey: sort.column,
        sortDir: sort.direction,
        striped: true,
        stickyHeader: true,
        w: "full",
        label: t("catalog.title"),
        onSort: view.Handler((event) => {
          const column = readOption(event.key, SORT_COLUMNS);
          if (!column) {
            return;
          }
          const direction = readOption(event.dir, SORT_DIRS) ?? "asc";
          app.uiState.catalogSort = { column, direction };
          app.fireUi();
        }),
        onRowPress: (event) => {
          if (event.key) selectModel(app, allModels, event.key);
        },
      }),
    ]),
  );

  return ui.col({ gap: SIZE.default, w: "full" }, [sectionCard(children)]);
}
