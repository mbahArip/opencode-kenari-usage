import ui from "@opencode/ui";
import {
  loadingState,
  priceRichItems,
  promoText,
  providerIcon,
  readOption,
  SIZE,
  sectionCard,
  sectionTitle,
  TEXTSIZE,
} from "../components/components";
import { formatContext } from "../components/format";
import type { MessageKey } from "../components/i18n";
import type { AppContext, CatalogColumn, CatalogSort, CatalogSortDir } from "../components/state";
import type { CatalogModel } from "../components/types";

const SORT_COLUMNS: ReadonlyArray<CatalogColumn> = [
  "rank",
  "model",
  "input",
  "output",
  "cacheRead",
  "cacheWrite",
  "context",
  "promo",
];
const SORT_DIRS: ReadonlyArray<CatalogSortDir> = ["asc", "desc"];

const SORT_KEYS: Record<CatalogColumn, MessageKey> = {
  rank: "catalog.col.rank",
  model: "catalog.col.model",
  input: "catalog.col.input",
  output: "catalog.col.output",
  cacheRead: "catalog.col.cacheRead",
  cacheWrite: "catalog.col.cacheWrite",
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
    case "cacheRead":
      return model.pricing.cacheReadPerM ?? 0;
    case "cacheWrite":
      return model.pricing.cacheWritePerM ?? 0;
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

function selectModel(app: AppContext, models: ReadonlyArray<CatalogModel>, id: string): void {
  const model = models.find((entry) => entry.id === id);
  if (!model) {
    app.toast.Error(app.t("catalog.failedSelect", { id }));
    return;
  }
  app.composer.SetModel("kenari", model.id);
  app.fireUi();
}

function modelListRow(app: AppContext, model: CatalogModel, isModelSelected: boolean): UiNode {
  const promo = promoText(app, model);
  const badges: UiNode[] = [];
  if (model.free) {
    badges.push(
      ui.row(
        {
          px: SIZE.sm,
          py: SIZE.xs,
          radius: SIZE.default,
          gap: SIZE.default,
          fill: "status-success-bg",
          shadow: "raised",
        },
        [
          ui.text(app.t("catalog.badge.free"), {
            size: TEXTSIZE.sm,
            color: "status-success",
          }),
        ],
      ),
    );
  } else if (model.included) {
    badges.push(
      ui.row(
        {
          px: SIZE.sm,
          py: SIZE.xs,
          radius: SIZE.default,
          gap: SIZE.default,
          fill: "status-warning-bg",
          shadow: "raised",
        },
        [
          ui.text(app.t("catalog.badge.included"), {
            size: TEXTSIZE.sm,
            color: "status-warning",
          }),
        ],
      ),
    );
  }
  if (promo.onSale) {
    badges.push(
      ui.row(
        {
          px: SIZE.sm,
          py: SIZE.xs,
          radius: SIZE.default,
          gap: SIZE.default,
          fill: "status-info-bg",
          shadow: "raised",
        },
        [
          ui.text(promo.label, {
            size: TEXTSIZE.sm,
            color: "status-info",
          }),
        ],
      ),
    );
  }
  return ui.box(
    {
      label: model.name,
      cursor: "pointer",
      selected: isModelSelected,
      hover: "surface-hover",
      press: "surface-press",
      radius: SIZE.sm,
      px: SIZE.default,
      py: SIZE.sm,
      w: "full",
      onPress: () => {
        if (isModelSelected) return;
        selectModel(app, [model], model.id);
      },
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
        ui.rich(
          [
            ...priceRichItems(app, model.pricing.inputPerM, model.originalPricing?.inputPerM),
            ` ${app.t("catalog.priceIn")} · `,
            ...priceRichItems(app, model.pricing.outputPerM, model.originalPricing?.outputPerM),
            ` ${app.t("catalog.priceOut")} · ${formatContext(model.contextLength)} ${app.t("catalog.priceCtx")}`,
          ],
          { size: TEXTSIZE.default, color: "text-weaker", truncate: true },
        ),
        ...(model.pricing.cacheReadPerM === undefined && model.pricing.cacheWritePerM === undefined
          ? []
          : [
              ui.rich(
                [
                  `${app.t("toolbar.cacheRead")} `,
                  ...priceRichItems(
                    app,
                    model.pricing.cacheReadPerM,
                    model.originalPricing?.cacheReadPerM,
                  ),
                  ` · ${app.t("toolbar.cacheWrite")} `,
                  ...priceRichItems(
                    app,
                    model.pricing.cacheWritePerM,
                    model.originalPricing?.cacheWritePerM,
                  ),
                ],
                { size: TEXTSIZE.default, color: "text-weaker", truncate: true },
              ),
            ]),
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

  const selected = app.composer.Model();
  const selectedModelId = selected?.providerId === "kenari" ? selected.modelId : undefined;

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
          key: "ocku:panel-sync",
          text: app.isUpdatingModels() ? t("catalog.syncBusy") : t("catalog.sync"),
          icon: "arrow-up-right",
          variant: "neutral",
          size: "small",
          loading: app.isUpdatingModels(),
          onPress: view.Handler(() => app.updateModels()),
        }),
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
            cols: 2,
            fill: "surface-1",
            pad: SIZE.sm,
            radius: SIZE.default,
            shadow: "raised",
          },
          [
            ui.button({
              key: `ocku:panel-catalog-view-table`,
              text: t("catalog.view.table"),
              variant: catalogView === "table" ? "neutral" : "ghost",
              size: "small",
              onPress: () => {
                app.uiState.catalogView = "table";
                app.fireUi();
              },
            }),
            ui.button({
              key: `ocku:panel-catalog-view-rows`,
              text: t("catalog.view.rows"),
              variant: catalogView === "rows" ? "neutral" : "ghost",
              size: "small",
              onPress: () => {
                app.uiState.catalogView = "rows";
                app.fireUi();
              },
            }),
          ],
        ),
      ],
    ),
  );

  const content: UiNode[] = [];

  children.push(
    ui.row(
      {
        px: SIZE.lg,
        w: "full",
      },
      [
        ui.field({
          key: "ocku:panel-search",
          editor: app.searchEditor,
          placeholder: t("catalog.searchPlaceholder"),
          icon: "magnifying-glass",
          clearable: true,
          size: "large",
          w: "full",
          label: t("catalog.search"),
          disabled: allModels.length === 0 || !snapshot.ready,
        }),
      ],
    ),
  );

  if (allModels.length === 0) {
    content.push(
      snapshot.ready
        ? ui.col(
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
              ui.text(t("catalog.empty"), { size: TEXTSIZE.default, color: "text-weak" }),
            ],
          )
        : loadingState(app, SIZE.xl, 160),
    );

    children.push(
      ui.col(
        {
          px: SIZE.lg,
          gap: SIZE.default,
        },
        content,
      ),
    );
    return ui.col({ gap: SIZE["2xl"], w: "full" }, [sectionCard(children)]);
  }

  if (visible.length === 0) {
    content.push(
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
          ui.text(t("catalog.noMatch"), { size: TEXTSIZE.default, color: "text-weak" }),
        ],
      ),
    );
    children.push(
      ui.col(
        {
          px: SIZE.lg,
          gap: SIZE.default,
        },
        content,
      ),
    );
    return ui.col({ gap: SIZE["2xl"], w: "full" }, [sectionCard(children)]);
  }

  if (catalogView === "rows") {
    content.push(
      ui.frame(
        {
          direction: "col",
          fill: "surface-1",
          radius: SIZE.default,
          minH: 160,
          w: "full",
          h: "full",
          shadow: "raised",
          gap: SIZE.default,
        },
        [
          ui.col(
            {
              radius: SIZE.default,
              clip: true,
              scrollY: true,
              maxH: 500,
              fill: "bg-base",
              shadow: "raised",
              w: "full",
              pad: SIZE.sm,
            },
            visible.map((model) => modelListRow(app, model, model.id === selectedModelId)),
          ),
          ui.row(
            {
              gap: SIZE.sm,
              pad: SIZE.sm,
            },
            [
              ui.icon("info", { color: "text-weak" }),
              ui.text(t("catalog.quickSwitch"), {
                color: "text-weak",
              }),
            ],
          ),
        ],
      ),
    );
    children.push(
      ui.col(
        {
          px: SIZE.lg,
          gap: SIZE.default,
        },
        content,
      ),
    );
    return ui.col({ gap: SIZE.default, w: "full" }, [sectionCard(children)]);
  }

  const rows = visible.map((model) => {
    const promo = promoText(app, model);
    const cacheRead = model.pricing.cacheReadPerM;
    const cacheWrite = model.pricing.cacheWritePerM;
    return {
      id: model.id,
      rank: String(model.rank),
      model: model.name,
      provider: model.provider,
      input: app.money(model.pricing.inputPerM),
      output: app.money(model.pricing.outputPerM),
      cacheRead: cacheRead === undefined ? "—" : app.money(cacheRead),
      cacheWrite: cacheWrite === undefined ? "—" : app.money(cacheWrite),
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
      key: "promo",
      title: t(SORT_KEYS.promo),
      width: 48,
      minW: 48,
      align: "center",
      sortable: true,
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
      key: "cacheRead",
      title: t(SORT_KEYS.cacheRead),
      width: 128,
      minW: 96,
      align: "end",
      mono: true,
      sortable: true,
    },
    {
      key: "cacheWrite",
      title: t(SORT_KEYS.cacheWrite),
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
  ];

  content.push(
    ui.frame(
      {
        direction: "col",
        fill: "surface-1",
        radius: SIZE.default,
        minH: 160,
        w: "full",
        h: "full",
        shadow: "raised",
        gap: SIZE.default,
      },
      [
        ui.box(
          {
            radius: SIZE.default,
            clip: true,
            scrollY: true,
            scrollX: true,
            maxH: 500,
            fill: "surface-selected",
            shadow: "raised",
            w: "full",
          },
          [
            ui.table({
              key: "ocku:panel-table",
              columns,
              rows,
              rowKey: "id",
              selectedKey: selectedModelId,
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
          ],
        ),
        ui.row(
          {
            gap: SIZE.sm,
            pad: SIZE.sm,
          },
          [
            ui.icon("info", { color: "text-weak" }),
            ui.text(t("catalog.quickSwitch"), {
              color: "text-weak",
            }),
          ],
        ),
      ],
    ),
  );

  children.push(
    ui.col(
      {
        px: SIZE.lg,
        gap: SIZE.default,
      },
      content,
    ),
  );

  return ui.col({ gap: SIZE.default, w: "full" }, [sectionCard(children)]);
}
