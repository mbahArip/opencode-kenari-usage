import ui from "@opencode/ui";
import type { AppContext } from "../components/state";
import type {
  CurrencyPreference,
  IndicatorDirection,
  IndicatorStyle,
  PacePrecision,
} from "../components/types";

export const SETTINGS_PAGE_ID = "ockq";

const REFRESH_OPTIONS = [15, 30, 45, 60, 90, 120, 300] as const;

function refreshOptions(current: number): Array<number> {
  const list: Array<number> = [...REFRESH_OPTIONS];
  if (!list.includes(current)) list.push(current);
  return list.sort((a, b) => a - b);
}

function readCurrency(value: string | undefined): CurrencyPreference | undefined {
  return value === "system" || value === "USD" || value === "IDR" ? value : undefined;
}

function readIndicator(value: string | undefined): IndicatorStyle | undefined {
  return value === "ring" || value === "bar" ? value : undefined;
}

function readIndicatorDirection(value: string | undefined): IndicatorDirection | undefined {
  return value === "used" || value === "remaining" ? value : undefined;
}

function readPacePrecision(value: string | undefined): PacePrecision | undefined {
  const parsed = Number(value);
  return parsed === 1 || parsed === 2 ? parsed : undefined;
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
      return ui.row({ align: "center", gap: 8, pad: 16 }, [
        ui.icon("circle-exclamation", { size: 16, tone: "warning" }),
        ui.text(error, { size: 12, color: "text-weak", grow: 1 }),
        ui.button({
          text: t("error.retry"),
          variant: "neutral",
          size: "small",
          onPress: () => app.refresh(),
        }),
      ]);
    }
    return ui.row({ align: "center", gap: 8, pad: 16 }, [
      ui.loader(),
      ui.text(t("loading"), { size: 12, color: "text-weak" }),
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

  const apiKeyControl = ui.col({ gap: 6, w: 260, align: "end" }, [
    ui.field({
      editor: app.apiKeyEditor,
      placeholder: t("settings.apiKey.placeholder"),
      secure: true,
      w: "full",
      label: t("settings.apiKey.title"),
      onSubmit: saveKey,
    }),
    ui.row({ align: "center", gap: 6, w: "full", wrap: true }, [
      ui.text(
        settings.hasApiKey
          ? t("settings.apiKey.set", { preview: settings.apiKeyPreview })
          : t("settings.apiKey.missing"),
        {
          size: 11,
          grow: 1,
          color: settings.hasApiKey ? "text-weaker" : "status-warning",
        },
      ),
      ui.button({
        text: t("settings.apiKey.save"),
        variant: "primary",
        size: "small",
        onPress: saveKey,
      }),
      ...(settings.hasApiKey
        ? [
            ui.button({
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
    value: settings.language,
    options: [
      { value: "en", label: "English" },
      { value: "id", label: "Bahasa Indonesia" },
    ],
    label: t("settings.language.title"),
    w: 180,
    onChange: view.Handler(async (event) => {
      const next = event.value === "en" || event.value === "id" ? event.value : undefined;
      if (!next || next === settings.language) return;
      await app.saveSettings({ language: next }, "settings.saved");
    }),
  });

  const currencySelect = ui.select({
    value: settings.currency,
    options: [
      { value: "system", label: t("settings.currency.system") },
      { value: "USD", label: "USD" },
      { value: "IDR", label: "IDR" },
    ],
    label: t("settings.currency.title"),
    w: 150,
    onChange: view.Handler(async (event) => {
      const next = readCurrency(event.value);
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
      const next = readIndicator(event.value);
      if (!next || next === settings.indicator) return;
      await app.saveSettings({ indicator: next }, "settings.saved");
    }),
  });

  const indicatorDirectionSelect = ui.select({
    value: settings.indicatorDirection,
    options: [
      { value: "remaining", label: t("settings.indicatorDirection.remaining") },
      { value: "used", label: t("settings.indicatorDirection.used") },
    ],
    label: t("settings.indicatorDirection.title"),
    w: 190,
    onChange: view.Handler(async (event) => {
      const next = readIndicatorDirection(event.value);
      if (!next || next === settings.indicatorDirection) return;
      await app.saveSettings({ indicatorDirection: next }, "settings.saved");
    }),
  });

  const pacePrecisionSelect = ui.select({
    value: String(settings.pacePrecision),
    options: [
      { value: "1", label: t("settings.pacePrecision.one") },
      { value: "2", label: t("settings.pacePrecision.two") },
    ],
    label: t("settings.pacePrecision.title"),
    w: 150,
    onChange: view.Handler(async (event) => {
      const next = readPacePrecision(event.value);
      if (!next || next === settings.pacePrecision) return;
      await app.saveSettings({ pacePrecision: next }, "settings.saved");
    }),
  });

  const refreshSelect = ui.select({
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

  const alertsSwitch = ui.switch({
    checked: settings.quotaAlerts,
    label: t("settings.alerts.title"),
    onChange: view.Handler(async (event) => {
      await app.saveSettings({ quotaAlerts: event.checked === true }, "settings.saved");
    }),
  });

  const syncButton = ui.button({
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
    ui.settingsRow(
      {
        id: "refresh",
        title: t("settings.refresh.title"),
        description: t("settings.refresh.desc"),
      },
      controlRow(refreshSelect),
    ),
    ui.settingsRow(
      { id: "alerts", title: t("settings.alerts.title"), description: t("settings.alerts.desc") },
      controlRow(alertsSwitch),
    ),
    ui.settingsRow(
      { id: "models", title: t("settings.sync.title"), description: t("settings.sync.desc") },
      controlRow(syncButton),
    ),
  ];

  return ui.col({ gap: 12, w: "full", maxW: 820 }, [ui.settingsList({ w: "full" }, rows)]);
}
