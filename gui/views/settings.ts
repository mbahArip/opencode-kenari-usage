import ui from "@opencode/ui";
import { controlBox, readOption, SIZE, TEXTSIZE } from "../components/components";
import type { AppContext } from "../components/state";
import type {
  CurrencyPreference,
  IndicatorDirection,
  IndicatorStyle,
  Language,
  PacePrecision,
} from "../components/types";

export const SETTINGS_PAGE_ID = "ockq";

const REFRESH_OPTIONS = [15, 30, 45, 60, 90, 120, 300] as const;
const LANGUAGES: ReadonlyArray<Language> = ["en", "id"];
const CURRENCIES: ReadonlyArray<CurrencyPreference> = ["system", "USD", "IDR"];
const INDICATORS: ReadonlyArray<IndicatorStyle> = ["ring", "bar"];
const INDICATOR_DIRECTIONS: ReadonlyArray<IndicatorDirection> = ["used", "remaining"];
const PACE_PRECISIONS: ReadonlyArray<PacePrecision> = [1, 2];

function refreshOptions(current: number): Array<number> {
  const list: Array<number> = [...REFRESH_OPTIONS];
  if (!list.includes(current)) list.push(current);
  return list.sort((a, b) => a - b);
}

function controlRow(node: UiNode): UiNode {
  return ui.row({ justify: "end", w: "full" }, [node]);
}

export function renderSettings(view: View, app: AppContext): UiNode | null {
  const snapshot = app.snapshot();
  const t = app.t;
  if (!snapshot) {
    const error = app.loadError();
    if (error) {
      return ui.row({ align: "center", gap: SIZE.default, pad: SIZE.xl }, [
        ui.icon("circle-exclamation", { size: TEXTSIZE.xl, tone: "warning" }),
        ui.text(error, { size: TEXTSIZE.default, color: "text-weak", grow: 1 }),
        ui.button({
          key: "ockq:settings-retry",
          text: t("error.retry"),
          variant: "neutral",
          size: "small",
          onPress: () => app.refresh(),
        }),
      ]);
    }
    return ui.row({ align: "center", gap: SIZE.default, pad: SIZE.xl }, [
      ui.loader(),
      ui.text(t("loading"), { size: TEXTSIZE.default, color: "text-weak" }),
    ]);
  }
  const settings = snapshot.settings;

  const saveKey = view.Handler(async () => {
    const value = app.apiKeyEditor.Text().trim();
    if (!value) return;
    const saved = await app.saveSettings({ apiKey: value }, "toast.apiKeySaved");
    if (saved) app.apiKeyEditor.SetText("");
  });

  const clearKey = view.Handler(async () => {
    const confirmed = await app.dialog.ConfirmAsync({
      title: t("settings.apiKey.clear"),
      body: t("settings.apiKey.clearConfirm"),
      confirmLabel: t("settings.apiKey.clear"),
      cancelLabel: t("catalog.cancel"),
      destructive: true,
    });
    if (confirmed) await app.saveSettings({ clearApiKey: true }, "toast.apiKeyCleared");
  });

  const apiKeyControl = ui.col({ gap: SIZE.sm, w: 260, align: "end" }, [
    ui.field({
      key: "ockq:settings-api-key",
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
      ui.button({
        key: "ockq:settings-api-key-save",
        text: t("settings.apiKey.save"),
        variant: "primary",
        size: "small",
        onPress: saveKey,
      }),
      ...(settings.hasApiKey
        ? [
            ui.button({
              key: "ockq:settings-api-key-clear",
              text: t("settings.apiKey.clear"),
              variant: "danger",
              size: "small",
              onPress: clearKey,
            }),
          ]
        : []),
    ]),
  ]);

  const languageSelect = ui.select({
    key: "ockq:settings-language",
    value: settings.language,
    options: [
      { value: "en", label: "English" },
      { value: "id", label: "Bahasa Indonesia" },
    ],
    label: t("settings.language.title"),
    w: 180,
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, LANGUAGES);
      if (!next || next === settings.language) return;
      await app.saveSettings({ language: next }, "settings.saved");
    }),
  });

  const currencySelect = ui.select({
    key: "ockq:settings-currency",
    value: settings.currency,
    options: [
      { value: "system", label: t("settings.currency.system") },
      { value: "USD", label: "USD" },
      { value: "IDR", label: "IDR" },
    ],
    label: t("settings.currency.title"),
    w: 150,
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
    key: "ockq:settings-indicator",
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
    key: "ockq:settings-indicator-direction",
    value: settings.indicatorDirection,
    options: [
      { value: "remaining", label: t("settings.indicatorDirection.remaining") },
      { value: "used", label: t("settings.indicatorDirection.used") },
    ],
    label: t("settings.indicatorDirection.title"),
    w: 190,
    onChange: view.Handler(async (event) => {
      const next = readOption(event.value, INDICATOR_DIRECTIONS);
      if (!next || next === settings.indicatorDirection) return;
      await app.saveSettings({ indicatorDirection: next }, "settings.saved");
    }),
  });

  const pacePrecisionSelect = ui.select({
    key: "ockq:settings-pace-precision",
    value: String(settings.pacePrecision),
    options: [
      { value: "1", label: t("settings.pacePrecision.one") },
      { value: "2", label: t("settings.pacePrecision.two") },
    ],
    label: t("settings.pacePrecision.title"),
    w: 150,
    onChange: view.Handler(async (event) => {
      const parsed = Number(event.value);
      const next = PACE_PRECISIONS.find((value) => value === parsed);
      if (!next || next === settings.pacePrecision) return;
      await app.saveSettings({ pacePrecision: next }, "settings.saved");
    }),
  });

  const refreshSelect = ui.select({
    key: "ockq:settings-refresh",
    value: String(settings.refreshSeconds),
    options: refreshOptions(settings.refreshSeconds).map((seconds) => ({
      value: String(seconds),
      label: t("settings.refresh.seconds", { count: seconds }),
    })),
    label: t("settings.refresh.title"),
    w: 130,
    onChange: view.Handler(async (event) => {
      const seconds = Number(event.value);
      if (!Number.isFinite(seconds) || seconds === settings.refreshSeconds) return;
      await app.saveSettings({ refreshSeconds: seconds }, "settings.saved");
    }),
  });

  const syncButton = ui.button({
    key: "ockq:settings-sync",
    text: app.isUpdatingModels() ? t("catalog.syncBusy") : t("settings.sync.title"),
    icon: "refresh",
    variant: "neutral",
    size: "small",
    loading: app.isUpdatingModels(),
    onPress: view.Handler(async () => {
      await app.updateModels();
    }),
  });

  const rows: UiNode[] = [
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
        id: "language",
        title: t("settings.language.title"),
        description: t("settings.language.desc"),
      },
      controlRow(controlBox([languageSelect])),
    ),
    ui.settingsRow(
      {
        id: "currency",
        title: t("settings.currency.title"),
        description: currencyDescription,
      },
      controlRow(controlBox([currencySelect])),
    ),
    ui.settingsRow(
      {
        id: "indicator",
        title: t("settings.indicator.title"),
        description: t("settings.indicator.desc"),
      },
      controlRow(controlBox([indicatorSelect])),
    ),
    ui.settingsRow(
      {
        id: "indicator-direction",
        title: t("settings.indicatorDirection.title"),
        description: t("settings.indicatorDirection.desc"),
      },
      controlRow(controlBox([indicatorDirectionSelect])),
    ),
    ui.settingsRow(
      {
        id: "pace-precision",
        title: t("settings.pacePrecision.title"),
        description: t("settings.pacePrecision.desc"),
      },
      controlRow(controlBox([pacePrecisionSelect])),
    ),
    ui.settingsRow(
      {
        id: "refresh",
        title: t("settings.refresh.title"),
        description: t("settings.refresh.desc"),
      },
      controlRow(controlBox([refreshSelect])),
    ),
    ui.settingsRow(
      { id: "models", title: t("settings.sync.title"), description: t("settings.sync.desc") },
      controlRow(syncButton),
    ),
  ];

  return ui.col({ gap: SIZE.lg, w: "full", maxW: 820 }, [ui.settingsList({ w: "full" }, rows)]);
}
