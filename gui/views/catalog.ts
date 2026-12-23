import ui from "@opencode/ui";
import { formatContext } from "../components/format";
import type { MessageKey } from "../components/i18n";
import {
  type AppContext,
  type CatalogFilter,
  type CatalogSort,
  updatedLabel,
} from "../components/state";
import type { CatalogModel } from "../components/types";

const FILTERS: ReadonlyArray<CatalogFilter> = ["all", "included", "free", "promo"];
const SORTS: ReadonlyArray<CatalogSort> = ["rank", "name", "price", "discount"];

const FILTER_KEYS: Record<CatalogFilter, MessageKey> = {
  all: "catalog.filter.all",
  included: "catalog.filter.included",
  free: "catalog.filter.free",
  promo: "catalog.filter.promo",
};

const SORT_KEYS: Record<CatalogSort, MessageKey> = {
  rank: "catalog.sort.rank",
  name: "catalog.sort.name",
  price: "catalog.sort.price",
  discount: "catalog.sort.discount",
};

function readFilter(value: string | undefined): CatalogFilter | undefined {
  return FILTERS.find((item) => item === value);
}

function readSort(value: string | undefined): CatalogSort | undefined {
  return SORTS.find((item) => item === value);
}

function matchesFilter(model: CatalogModel, filter: CatalogFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "included":
      return model.included;
    case "free":
      return model.free;
    case "promo":
      return model.discountPct !== undefined || model.promoTeaser !== undefined;
  }
}

function sortModels(
  models: ReadonlyArray<CatalogModel>,
  sort: CatalogSort,
  language: "en" | "id",
): Array<CatalogModel> {
  const list = [...models];
  switch (sort) {
    case "rank":
      list.sort((a, b) => a.rank - b.rank);
      break;
    case "name":
      list.sort((a, b) => a.name.localeCompare(b.name, language === "id" ? "id-ID" : "en-US"));
      break;
    case "price":
      list.sort((a, b) => a.pricing.inputPerM - b.pricing.inputPerM || a.rank - b.rank);
      break;
    case "discount":
      list.sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0) || a.rank - b.rank);
      break;
  }
  return list;
}

export function renderCatalog(view: View, app: AppContext): UiNode {
  const snapshot = app.snapshot();
  const t = app.t;
  const allModels = snapshot?.catalog ?? [];
  const filter = app.uiState.catalogFilter;
  const sort = app.uiState.catalogSort;
  const query = app.searchEditor.Text().trim().toLowerCase();
  const visible = sortModels(
    allModels.filter(
      (model) =>
        matchesFilter(model, filter) &&
        (query === "" ||
          `${model.name} ${model.id} ${model.provider}`.toLowerCase().includes(query)),
    ),
    sort,
    app.language(),
  );

  const children: UiNode[] = [];

  children.push(
    ui.row({ align: "center", gap: 8, w: "full" }, [
      ui.col({ gap: 1, grow: 1 }, [
        ui.text(t("catalog.title"), { size: 13, weight: "semibold", color: "text-strong" }),
        ui.text(
          `${t("catalog.count", { count: allModels.length })}${
            snapshot ? ` · ${updatedLabel(app, snapshot.fetchedAt)}` : ""
          }`,
          { size: 11, color: "text-weaker" },
        ),
      ]),
      ui.button({
        text: app.isUpdatingModels() ? t("catalog.syncBusy") : t("catalog.sync"),
        icon: "refresh",
        variant: "neutral",
        size: "small",
        loading: app.isUpdatingModels(),
        onPress: view.Handler(() => app.updateModels()),
      }),
    ]),
  );

  children.push(
    ui.row({ gap: 6, wrap: true, align: "center", w: "full" }, [
      ui.badge({
        text: t("catalog.summary.total", { count: allModels.length }),
        variant: "neutral",
      }),
      ui.badge({
        text: t("catalog.summary.included", {
          count: allModels.filter((model) => model.included).length,
        }),
        variant: "accent",
      }),
      ui.badge({
        text: t("catalog.summary.free", { count: allModels.filter((model) => model.free).length }),
        variant: "success",
      }),
      ui.badge({
        text: t("catalog.summary.promo", {
          count: allModels.filter(
            (model) => model.discountPct !== undefined || model.promoTeaser !== undefined,
          ).length,
        }),
        variant: "warning",
      }),
    ]),
  );

  if (snapshot?.catalogMeta?.freeTier) {
    children.push(
      ui.text(
        t("catalog.freeTier", {
          rpm: snapshot.catalogMeta.freeTier.rpm,
          daily: snapshot.catalogMeta.freeTier.daily,
        }),
        { size: 11, color: "text-weaker" },
      ),
    );
  }

  children.push(
    ui.field({
      editor: app.searchEditor,
      placeholder: t("catalog.searchPlaceholder"),
      icon: "search",
      clearable: true,
      w: "full",
      label: t("catalog.search"),
    }),
  );

  children.push(
    ui.row({ gap: 8, w: "full", align: "center" }, [
      ui.select({
        value: filter,
        options: FILTERS.map((value) => ({ value, label: t(FILTER_KEYS[value]) })),
        label: t("catalog.filter"),
        help: t("catalog.filter"),
        grow: 1,
        onChange: view.Handler((event) => {
          const next = readFilter(event.value);
          if (next) {
            app.uiState.catalogFilter = next;
            app.fireUi();
          }
        }),
      }),
      ui.select({
        value: sort,
        options: SORTS.map((value) => ({ value, label: t(SORT_KEYS[value]) })),
        label: t("catalog.sort"),
        help: t("catalog.sort"),
        grow: 1,
        onChange: view.Handler((event) => {
          const next = readSort(event.value);
          if (next) {
            app.uiState.catalogSort = next;
            app.fireUi();
          }
        }),
      }),
    ]),
  );

  if (allModels.length === 0) {
    children.push(
      snapshot?.ready
        ? ui.text(t("catalog.empty"), { size: 12, color: "text-weak" })
        : ui.row({ align: "center", gap: 8 }, [
            ui.loader(),
            ui.text(t("catalog.loading"), { size: 12, color: "text-weak" }),
          ]),
    );
    return ui.col({ gap: 10, w: "full" }, children);
  }

  if (visible.length === 0) {
    children.push(ui.text(t("catalog.noMatch"), { size: 12, color: "text-weak" }));
    return ui.col({ gap: 10, w: "full" }, children);
  }

  const rows = visible.map((model) => ({
    id: model.id,
    rank: String(model.rank),
    model: model.name,
    provider: model.provider,
    plan: model.free
      ? t("catalog.free")
      : model.included
        ? t("catalog.included")
        : model.subscriberOnly
          ? t("catalog.subscriber")
          : t("catalog.paid"),
    input: app.money(model.pricing.inputPerM),
    output: app.money(model.pricing.outputPerM),
    context: formatContext(model.contextLength),
    promo:
      model.discountPct !== undefined
        ? t("catalog.onDiscount", { pct: model.discountPct })
        : (model.promoTeaser ?? "—"),
  }));

  children.push(
    ui.table({
      columns: [
        { key: "rank", title: t("catalog.col.rank"), width: 34, align: "end", mono: true },
        { key: "model", title: t("catalog.col.model"), width: "full", minW: 150 },
        { key: "provider", title: t("catalog.col.provider"), width: 96 },
        { key: "plan", title: t("catalog.col.plan"), width: 100 },
        { key: "input", title: t("catalog.col.input"), width: 150, align: "end", mono: true },
        { key: "output", title: t("catalog.col.output"), width: 150, align: "end", mono: true },
        { key: "context", title: t("catalog.col.context"), width: 68, align: "end", mono: true },
        { key: "promo", title: t("catalog.col.promo"), width: 104 },
      ],
      rows,
      rowKey: "id",
      striped: true,
      stickyHeader: true,
      w: "full",
      label: t("catalog.title"),
    }),
  );

  return ui.col({ gap: 10, w: "full" }, children);
}
