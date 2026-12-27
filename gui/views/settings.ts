import ui from "@opencode/ui";
import { KENARI_ICON_BW, readOption, SIZE, sectionTitle, TEXTSIZE } from "../components/components";
import type { AppContext } from "../components/state";
import type {
  CatalogView,
  CurrencyPreference,
  IndicatorDirection,
  IndicatorStyle,
  Language,
  PacePrecision,
  PanelMetric,
  PanelRange,
  PanelTab,
  UsageRange,
} from "../components/types";

export const SETTINGS_PAGE_ID = "ocku";

const REFRESH_OPTIONS = [15, 30, 45, 60, 90, 120, 300] as const;
const LANGUAGES: ReadonlyArray<Language> = ["en", "id"];
const CURRENCIES: ReadonlyArray<CurrencyPreference> = ["system", "USD", "IDR"];
const INDICATORS: ReadonlyArray<IndicatorStyle> = ["ring", "bar"];
const INDICATOR_DIRECTIONS: ReadonlyArray<IndicatorDirection> = ["used", "remaining"];
const PACE_PRECISIONS: ReadonlyArray<PacePrecision> = [1, 2];
const CATALOG_VIEWS: ReadonlyArray<CatalogView> = ["table", "rows"];
const PANEL_METRICS: ReadonlyArray<PanelMetric> = ["requests", "cost"];
const PANEL_RANGES: ReadonlyArray<PanelRange> = ["today", "7d", "30d"];
const POPOVER_RANGES: ReadonlyArray<UsageRange> = ["today", "24h", "7d", "30d"];
const PANEL_TABS: ReadonlyArray<PanelTab> = ["usage", "models"];
const RANGE_LABELS = {
  today: "range.today",
  "24h": "range.24h",
  "7d": "range.7d",
  "30d": "range.30d",
} as const;

function refreshOptions(current: number): Array<number> {
  const list: Array<number> = [...REFRESH_OPTIONS];
  if (!list.includes(current)) list.push(current);
  return list.sort((a, b) => a - b);
}

function controlRow(node: UiNode): UiNode {
  return ui.row({ justify: "end", h: "full", w: "full", grow: 1 }, [node]);
}

export function renderSettings(view: View, app: AppContext): UiNode | null {
  const snapshot = app.snapshot();
  const t = app.t;
  if (!snapshot) {
    const error = app.loadError();
    if (error) {
      return ui.col(
        {
          align: "center",
          justify: "center",
          gap: SIZE.default,
          pad: SIZE.xl,
          w: "full",
          fill: "surface-1",
          radius: SIZE.default,
          minH: 120,
        },
        [
          ui.icon("circle-exclamation", { color: "status-danger", size: TEXTSIZE["4xl"] }),
          ui.text(error, { size: TEXTSIZE.default, color: "status-danger" }),
          ui.button({
            key: "ocku:settings-retry",
            text: t("error.retry"),
            size: "small",
            mt: SIZE.default,
            onPress: () => app.refresh(),
          }),
        ],
      );
    }
    return ui.col(
      {
        align: "center",
        justify: "center",
        gap: SIZE.default,
        pad: SIZE.xl,
        w: "full",
        fill: "surface-1",
        radius: SIZE.default,
        minH: 120,
      },
      [ui.loader(), ui.text(t("loading"), { size: TEXTSIZE.default, color: "text-weak" })],
    );
  }
  const settings = snapshot.settings;
  const apiKeyDraft = app.apiKeyEditor.Text().trim();

  const saveKey = view.Handler(async () => {
    const value = app.apiKeyEditor.Text().trim();
    if (!value) {
      app.toast.Error(t("settings.apiKey.title"), t("settings.apiKey.required"));
      return;
    }
    const saved = await app.saveSettings({ apiKey: value }, "toast.apiKeySaved");
    if (saved) app.apiKeyEditor.SetText("");
  });

  const clearKey = view.Handler(async () => {
    const confirmed = await app.dialog.ConfirmAsync({
      title: t("settings.apiKey.clearConfirmTitle"),
      body: t("settings.apiKey.clearConfirm"),
      confirmLabel: t("settings.apiKey.clear"),
      cancelLabel: t("catalog.cancel"),
      destructive: true,
    });
    if (confirmed) await app.saveSettings({ clearApiKey: true }, "toast.apiKeyCleared");
  });

  const apiKeyControl = ui.col({ gap: SIZE.default, align: "end", w: "full" }, [
    ui.field({
      key: "ocku:settings-api-key",
      editor: app.apiKeyEditor,
      placeholder: t("settings.apiKey.placeholder"),
      secure: true,
      w: "full",
      label: t("settings.apiKey.title"),
      onSubmit: saveKey,
    }),
    ui.row({ align: "center", gap: SIZE.sm, w: "full", wrap: true }, [
      ui.text(
        settings.hasApiKey
          ? t("settings.apiKey.set", { preview: settings.apiKeyPreview })
          : t("settings.apiKey.missing"),
        {
          size: TEXTSIZE.sm,
          grow: 1,
          color: settings.hasApiKey ? "text-weaker" : "status-warning",
        },
      ),
      ...(settings.hasApiKey
        ? [
            ui.button({
              key: "ocku:settings-api-key-clear",
              text: t("settings.apiKey.clear"),
              variant: "danger",
              size: "small",
              onPress: clearKey,
            }),
          ]
        : []),
      ui.button({
        key: "ocku:settings-api-key-save",
        text: settings.hasApiKey ? t("settings.apiKey.update") : t("settings.apiKey.save"),
        variant: "primary",
        size: "small",
        disabled: apiKeyDraft.length === 0,
        onPress: saveKey,
      }),
    ]),
  ]);

  const languageSelect = ui.select({
    key: "ocku:settings-language",
    value: settings.language,
    options: [
      { value: "en", label: "English" },
      { value: "id", label: "Bahasa Indonesia" },
    ],
    label: t("settings.language.title"),
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, LANGUAGES);
      if (!next || next === settings.language) return;
      await app.saveSettings({ language: next }, "settings.saved");
    }),
  });

  const currencySelect = ui.select({
    key: "ocku:settings-currency",
    value: settings.currency,
    options: [
      { value: "system", label: t("settings.currency.system") },
      { value: "USD", label: "USD" },
      { value: "IDR", label: "IDR" },
    ],
    label: t("settings.currency.title"),
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, CURRENCIES);
      if (!next || next === settings.currency) return;
      await app.saveSettings({ currency: next }, "settings.saved");
    }),
  });

  const currencyDescription =
    settings.currency === "system"
      ? `${t("settings.currency.desc")} ${t("settings.systemNote", { code: app.currencyCode() })}`
      : t("settings.currency.desc");

  const indicatorSelect = ui.select({
    key: "ocku:settings-indicator",
    value: settings.indicator,
    options: [
      { value: "ring", label: t("settings.indicator.ring") },
      { value: "bar", label: t("settings.indicator.bar") },
    ],
    label: t("settings.indicator.title"),
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, INDICATORS);
      if (!next || next === settings.indicator) return;
      await app.saveSettings({ indicator: next }, "settings.saved");
    }),
  });

  const indicatorDirectionSelect = ui.select({
    key: "ocku:settings-indicator-direction",
    value: settings.indicatorDirection,
    options: [
      { value: "remaining", label: t("settings.indicatorDirection.remaining") },
      { value: "used", label: t("settings.indicatorDirection.used") },
    ],
    label: t("settings.indicatorDirection.title"),
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, INDICATOR_DIRECTIONS);
      if (!next || next === settings.indicatorDirection) return;
      await app.saveSettings({ indicatorDirection: next }, "settings.saved");
    }),
  });

  const pacePrecisionSelect = ui.select({
    key: "ocku:settings-pace-precision",
    value: String(settings.pacePrecision),
    options: [
      { value: "1", label: t("settings.pacePrecision.one") },
      { value: "2", label: t("settings.pacePrecision.two") },
    ],
    label: t("settings.pacePrecision.title"),
    onChange: view.Handler(async (event) => {
      const parsed = Number(event.value);
      const next = PACE_PRECISIONS.find((value) => value === parsed);
      if (!next || next === settings.pacePrecision) return;
      await app.saveSettings({ pacePrecision: next }, "settings.saved");
    }),
  });

  const refreshSelect = ui.select({
    key: "ocku:settings-refresh",
    value: String(settings.refreshSeconds),
    options: refreshOptions(settings.refreshSeconds).map((seconds) => ({
      value: String(seconds),
      label: t("settings.refresh.seconds", { count: seconds }),
    })),
    label: t("settings.refresh.title"),
    onChange: view.Handler(async (event) => {
      const seconds = Number(event.value);
      if (!Number.isFinite(seconds) || seconds === settings.refreshSeconds) return;
      await app.saveSettings({ refreshSeconds: seconds }, "settings.saved");
    }),
  });

  const catalogViewSelect = ui.select({
    key: "ocku:settings-default-catalog-view",
    value: settings.defaultCatalogView,
    options: CATALOG_VIEWS.map((value) => ({
      value,
      label: t(value === "table" ? "catalog.view.table" : "catalog.view.rows"),
    })),
    label: t("settings.defaultCatalogView.title"),
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, CATALOG_VIEWS);
      if (!next || next === settings.defaultCatalogView) return;
      await app.saveSettings({ defaultCatalogView: next }, "settings.saved");
    }),
  });

  const panelMetricSelect = ui.select({
    key: "ocku:settings-default-panel-metric",
    value: settings.defaultPanelMetric,
    options: PANEL_METRICS.map((value) => ({
      value,
      label: t(value === "requests" ? "panel.metric.requests" : "panel.metric.cost"),
    })),
    label: t("settings.defaultPanelMetric.title"),
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, PANEL_METRICS);
      if (!next || next === settings.defaultPanelMetric) return;
      await app.saveSettings({ defaultPanelMetric: next }, "settings.saved");
    }),
  });

  const panelRangeSelect = ui.select({
    key: "ocku:settings-default-panel-range",
    value: settings.defaultPanelRange,
    options: PANEL_RANGES.map((value) => ({ value, label: t(RANGE_LABELS[value]) })),
    label: t("settings.defaultPanelRange.title"),
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, PANEL_RANGES);
      if (!next || next === settings.defaultPanelRange) return;
      await app.saveSettings({ defaultPanelRange: next }, "settings.saved");
    }),
  });

  const popoverRangeSelect = ui.select({
    key: "ocku:settings-default-popover-range",
    value: settings.defaultPopoverRange,
    options: POPOVER_RANGES.map((value) => ({ value, label: t(RANGE_LABELS[value]) })),
    label: t("settings.defaultPopoverRange.title"),
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, POPOVER_RANGES);
      if (!next || next === settings.defaultPopoverRange) return;
      await app.saveSettings({ defaultPopoverRange: next }, "settings.saved");
    }),
  });

  const panelTabSelect = ui.select({
    key: "ocku:settings-default-panel-tab",
    value: settings.defaultPanelTab,
    options: PANEL_TABS.map((value) => ({
      value,
      label: t(value === "usage" ? "panel.tab.usage" : "panel.tab.models"),
    })),
    label: t("settings.defaultPanelTab.title"),
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, PANEL_TABS);
      if (!next || next === settings.defaultPanelTab) return;
      await app.saveSettings({ defaultPanelTab: next }, "settings.saved");
    }),
  });

  const syncButton = ui.button({
    key: "ocku:settings-sync",
    text: app.isUpdatingModels() ? t("catalog.syncBusy") : t("settings.sync.title"),
    icon: "refresh",
    variant: "neutral",
    size: "small",
    loading: app.isUpdatingModels(),
    onPress: view.Handler(async () => {
      await app.updateModels();
    }),
  });

  const dashboardButton = ui.button({
    key: "ocku:settings-api-key-dashboard",
    text: t("settings.apiKey.linkButton"),
    icon: "arrow-up-right",
    variant: "neutral",
    size: "small",
    onPress: () => {
      app.system.OpenExternal("https://kenari.id/keys");
    },
  });

  const accountRows: UiNode[] = [
    ui.settingsRow(
      {
        id: "api-key",
        title: t("settings.apiKey.title"),
        description: t("settings.apiKey.desc"),
      },
      controlRow(apiKeyControl),
    ),
    ui.settingsRow(
      {
        id: "api-key-dashboard",
        title: t("settings.apiKey.linkTitle"),
        description: t("settings.apiKey.linkDesc"),
      },
      controlRow(dashboardButton),
    ),
  ];

  const displayRows: UiNode[] = [
    ui.settingsRow(
      {
        id: "language",
        title: t("settings.language.title"),
        description: t("settings.language.desc"),
      },
      controlRow(languageSelect),
    ),
    ui.settingsRow(
      {
        id: "currency",
        title: t("settings.currency.title"),
        description: currencyDescription,
      },
      controlRow(currencySelect),
    ),
    ui.settingsRow(
      {
        id: "indicator",
        title: t("settings.indicator.title"),
        description: t("settings.indicator.desc"),
      },
      controlRow(indicatorSelect),
    ),
    ui.settingsRow(
      {
        id: "indicator-direction",
        title: t("settings.indicatorDirection.title"),
        description: t("settings.indicatorDirection.desc"),
      },
      controlRow(indicatorDirectionSelect),
    ),
    ui.settingsRow(
      {
        id: "pace-precision",
        title: t("settings.pacePrecision.title"),
        description: t("settings.pacePrecision.desc"),
      },
      controlRow(pacePrecisionSelect),
    ),
  ];

  const viewsRows: UiNode[] = [
    ui.settingsRow(
      {
        id: "default-catalog-view",
        title: t("settings.defaultCatalogView.title"),
        description: t("settings.defaultCatalogView.desc"),
      },
      controlRow(catalogViewSelect),
    ),
    ui.settingsRow(
      {
        id: "default-panel-metric",
        title: t("settings.defaultPanelMetric.title"),
        description: t("settings.defaultPanelMetric.desc"),
      },
      controlRow(panelMetricSelect),
    ),
    ui.settingsRow(
      {
        id: "default-panel-range",
        title: t("settings.defaultPanelRange.title"),
        description: t("settings.defaultPanelRange.desc"),
      },
      controlRow(panelRangeSelect),
    ),
    ui.settingsRow(
      {
        id: "default-popover-range",
        title: t("settings.defaultPopoverRange.title"),
        description: t("settings.defaultPopoverRange.desc"),
      },
      controlRow(popoverRangeSelect),
    ),
    ui.settingsRow(
      {
        id: "default-panel-tab",
        title: t("settings.defaultPanelTab.title"),
        description: t("settings.defaultPanelTab.desc"),
      },
      controlRow(panelTabSelect),
    ),
  ];

  const syncRows: UiNode[] = [
    ui.settingsRow(
      {
        id: "refresh",
        title: t("settings.refresh.title"),
        description: t("settings.refresh.desc"),
      },
      controlRow(refreshSelect),
    ),
    ui.settingsRow(
      { id: "models", title: t("settings.sync.title"), description: t("settings.sync.desc") },
      controlRow(syncButton),
    ),
  ];

  const heroVersion = snapshot.version
    ? t("settings.about.version.value", { version: snapshot.version })
    : undefined;

  return ui.col({ gap: SIZE.xl, w: "full" }, [
    ui.col({ gap: SIZE.xl, w: "full", pb: SIZE.default }, [
      ui.row({ grow: 1, align: "center", justify: "between", gap: SIZE.default }, [
        ui.col({ gap: SIZE.default }, [
          ui.col({}, [
            ui.row({ align: "end", gap: SIZE.default }, [
              ui.text(t("panel.title"), {
                size: TEXTSIZE["4xl"],
                weight: "bold",
                color: "text-base",
              }),
              ...(heroVersion
                ? [
                    ui.text(heroVersion, {
                      size: TEXTSIZE.lg,
                      weight: "medium",
                      color: "text-weak",
                    }),
                  ]
                : []),
            ]),
            ui.row({ align: "center" }, [
              ui.text(t("settings.about.hero.by"), {
                color: "text-weak",
              }),
              ui.button({
                key: "ocku:settings-hero-author",
                text: "mbahArip",
                size: "small",
                variant: "ghost",
                px: SIZE.xs,
                py: 0,
                onPress: () => {
                  app.system.OpenExternal(t("settings.about.hero.profileUrl"));
                },
              }),
              ui.text(t("settings.about.hero.license"), {
                color: "text-weak",
              }),
            ]),
          ]),
        ]),
        ui.icon(KENARI_ICON_BW, { size: 48, color: "icon-weaker" }),
      ]),
      ui.row({ gap: SIZE.default, w: "full" }, [
        ui.button({
          key: "ocku:settings-hero-repository",
          text: t("settings.about.hero.repository"),
          icon: "github",
          grow: 1,
          size: "large",
          onPress: () => {
            app.system.OpenExternal(t("settings.about.hero.repositoryUrl"));
          },
        }),
        ui.button({
          key: "ocku:settings-hero-website",
          text: t("settings.about.hero.website"),
          icon: "globe",
          grow: 1,
          size: "large",
          onPress: () => {
            app.system.OpenExternal(t("settings.about.hero.websiteUrl"));
          },
        }),
      ]),
    ]),
    ui.divider(),
    ui.col({ gap: SIZE.default, w: "full" }, [
      sectionTitle(t("settings.group.account")),
      ui.settingsList({ w: "full" }, accountRows),
    ]),
    ui.col({ gap: SIZE.default, w: "full" }, [
      sectionTitle(t("settings.group.display")),
      ui.settingsList({ w: "full" }, displayRows),
    ]),
    ui.col({ gap: SIZE.default, w: "full" }, [
      sectionTitle(t("settings.group.views")),
      ui.settingsList({ w: "full" }, viewsRows),
    ]),
    ui.col({ gap: SIZE.default, w: "full" }, [
      sectionTitle(t("settings.group.sync")),
      ui.settingsList({ w: "full" }, syncRows),
    ]),
    ui.col({ gap: SIZE.default, w: "full" }, [
      sectionTitle(t("settings.group.attribution")),
      ui.col({ gap: SIZE.default, py: SIZE.default }, [
        ui.text(t("settings.attribution.kenari"), {
          color: "text-weak",
        }),
        ui.text(t("settings.attribution.providers"), { color: "text-weak" }),
      ]),
    ]),
  ]);
}
