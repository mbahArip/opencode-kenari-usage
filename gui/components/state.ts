import { formatElapsedSince, formatMoney, resolveCurrency } from "./format";
import { type MessageKey, translate } from "./i18n";
import type {
  CatalogView,
  CurrencyCode,
  CurrencyPreference,
  IndicatorDirection,
  IndicatorStyle,
  Language,
  MascotState,
  PacePrecision,
  PanelMetric,
  PanelRange,
  PanelTab,
  PublicSettings,
  SnapshotPayload,
  UsageRange,
} from "./types";

export type { CatalogView, MascotState, PanelMetric, PanelRange, PanelTab } from "./types";

export type CatalogColumn =
  | "rank"
  | "model"
  | "input"
  | "output"
  | "cacheRead"
  | "cacheWrite"
  | "context"
  | "promo";
export type CatalogSortDir = "asc" | "desc";
export interface CatalogSort {
  readonly column: CatalogColumn;
  readonly direction: CatalogSortDir;
}

export interface UiState {
  popoverRange: UsageRange;
  panelRange: PanelRange;
  panelMetric: PanelMetric;
  panelTab: PanelTab;
  catalogSort: CatalogSort;
  catalogView: CatalogView;
  expandedModels: boolean;
  mascotState: MascotState;
  mascotVariant: number;
  mascotDoneAt: number;
}

export interface SettingsPatchInput {
  apiKey?: string;
  clearApiKey?: boolean;
  language?: Language;
  currency?: CurrencyPreference;
  indicator?: IndicatorStyle;
  indicatorDirection?: IndicatorDirection;
  pacePrecision?: PacePrecision;
  refreshSeconds?: number;
  defaultCatalogView?: CatalogView;
  defaultPanelMetric?: PanelMetric;
  defaultPanelRange?: PanelRange;
  defaultPopoverRange?: UsageRange;
  defaultPanelTab?: PanelTab;
}

export interface AppContext {
  readonly toast: ToastService;
  readonly composer: ComposerService;
  readonly dialog: DialogService;
  readonly popover: PopoverService;
  readonly system: SystemService;
  readonly app: AppService;
  readonly layout: LayoutService;
  readonly i18n: I18nService;
  readonly sessions: SessionsService;
  readonly apiKeyEditor: Editor;
  readonly searchEditor: Editor;
  readonly snapshot: () => SnapshotPayload | undefined;
  readonly loadError: () => string | undefined;
  readonly now: () => number;
  readonly language: () => Language;
  readonly t: (key: MessageKey, args?: Record<string, string | number>) => string;
  readonly money: (rupiah: number) => string;
  readonly currencyCode: () => CurrencyCode;
  readonly pacePrecision: () => PacePrecision;
  readonly usdIdrRate: () => number;
  readonly version: () => string;
  readonly settingsVersion: () => string;
  readonly panelVersion: () => string;
  readonly tickVersion: () => string;
  readonly uiState: UiState;
  readonly fireUi: () => void;
  readonly refresh: () => void;
  readonly saveSettings: (
    patch: SettingsPatchInput,
    successKey?: MessageKey,
  ) => Promise<PublicSettings | undefined>;
  readonly updateModels: () => Promise<void>;
  readonly isUpdatingModels: () => boolean;
  readonly isRefreshing: () => boolean;
  readonly markNotificationsSeen: () => void;
}

export interface AppState {
  readonly context: AppContext;
}

// The server RPC protocol wraps method results as `{ output: <result> }`
// (`@opencode/protocol` RpcOutput). The host passes the HTTP body through
// untouched, so unwrap here at the boundary.
function rpcOutput(json: unknown): unknown {
  if (typeof json === "object" && json !== null && "output" in json) return json.output;
  return json;
}

function readPublicSettings(value: unknown): PublicSettings | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  if (!("hasApiKey" in value) || typeof value.hasApiKey !== "boolean") return undefined;
  if (!("language" in value) || (value.language !== "en" && value.language !== "id")) {
    return undefined;
  }
  if (!("currency" in value)) return undefined;
  if (!("indicator" in value) || (value.indicator !== "ring" && value.indicator !== "bar")) {
    return undefined;
  }
  if (
    !("indicatorDirection" in value) ||
    (value.indicatorDirection !== "used" && value.indicatorDirection !== "remaining")
  ) {
    return undefined;
  }
  if (!("pacePrecision" in value) || (value.pacePrecision !== 1 && value.pacePrecision !== 2)) {
    return undefined;
  }
  if (!("refreshSeconds" in value) || typeof value.refreshSeconds !== "number") return undefined;
  if (
    !("defaultCatalogView" in value) ||
    (value.defaultCatalogView !== "table" && value.defaultCatalogView !== "rows")
  ) {
    return undefined;
  }
  if (
    !("defaultPanelMetric" in value) ||
    (value.defaultPanelMetric !== "requests" && value.defaultPanelMetric !== "cost")
  ) {
    return undefined;
  }
  if (
    !("defaultPanelRange" in value) ||
    (value.defaultPanelRange !== "today" &&
      value.defaultPanelRange !== "7d" &&
      value.defaultPanelRange !== "30d")
  ) {
    return undefined;
  }
  if (
    !("defaultPopoverRange" in value) ||
    (value.defaultPopoverRange !== "today" &&
      value.defaultPopoverRange !== "24h" &&
      value.defaultPopoverRange !== "7d" &&
      value.defaultPopoverRange !== "30d")
  ) {
    return undefined;
  }
  if (
    !("defaultPanelTab" in value) ||
    (value.defaultPanelTab !== "usage" && value.defaultPanelTab !== "models")
  ) {
    return undefined;
  }
  return value as PublicSettings;
}

function readSnapshotPayload(json: unknown): SnapshotPayload | undefined {
  const value = rpcOutput(json);
  if (typeof value !== "object" || value === null) return undefined;
  if (!("settings" in value) || readPublicSettings(value.settings) === undefined) return undefined;
  if (!("errors" in value) || !Array.isArray(value.errors)) return undefined;
  if (!("usage" in value) || !("series" in value) || !("localUsage" in value)) return undefined;
  if (!("catalog" in value) || !Array.isArray(value.catalog)) return undefined;
  if (!("notifications" in value) || typeof value.notifications !== "object") return undefined;
  if (value.notifications === null) return undefined;
  return value as SnapshotPayload;
}

function readSettingsPayload(json: unknown): PublicSettings | undefined {
  return readPublicSettings(rpcOutput(json));
}

function readModelCount(json: unknown): number | undefined {
  const value = rpcOutput(json);
  if (typeof value !== "object" || value === null || !("count" in value)) return undefined;
  return typeof value.count === "number" ? value.count : undefined;
}

export function createState(ctx: WindowContext): AppState {
  const Composer = ctx.GetService("Composer");
  const Server = ctx.GetService("Server");
  const Toast = ctx.GetService("Toast");
  const Dialog = ctx.GetService("Dialog");
  const Popover = ctx.GetService("Popover");
  const System = ctx.GetService("System");
  const App = ctx.GetService("App");
  const Layout = ctx.GetService("Layout");
  const I18n = ctx.GetService("I18n");
  const Sessions = ctx.GetService("Sessions");
  const Models = ctx.GetService("Models");
  const apiKeyEditor = ctx.CreateEditor("");
  const searchEditor = ctx.CreateEditor("");

  const dataSignal = ctx.CreateSignal();
  const uiSignal = ctx.CreateSignal();
  const clockSignal = ctx.CreateSignal();

  let snapshot: SnapshotPayload | undefined;
  let loadError: string | undefined;
  let disposed = false;
  let refreshing = false;
  let refreshQueued = false;
  let updatingModels = false;
  let manualRefreshing = false;
  let defaultsApplied = false;

  const uiState: UiState = {
    popoverRange: "24h",
    panelRange: "7d",
    panelMetric: "requests",
    panelTab: "usage",
    catalogSort: { column: "rank", direction: "asc" },
    catalogView: "rows",
    expandedModels: false,
    mascotState: "idle",
    mascotVariant: 0,
    mascotDoneAt: 0,
  };

  searchEditor.Changed.Connect(() => {
    uiSignal.Fire();
  });
  Sessions.Changed.Connect(() => {
    dataSignal.Fire();
  });
  Sessions.RoutedChanged.Connect(() => {
    dataSignal.Fire();
  });
  Composer.PickerChanged.Connect(() => {
    uiSignal.Fire();
  });

  function language(): Language {
    if (snapshot) return snapshot.settings?.language ?? "en";
    return App.Locale().toLowerCase().startsWith("id") ? "id" : "en";
  }

  function t(key: MessageKey, args?: Record<string, string | number>): string {
    return translate(language(), key, args);
  }

  function currencyCode(): CurrencyCode {
    return resolveCurrency(snapshot?.settings?.currency ?? "system", App.Locale());
  }

  function usdIdrRate(): number {
    return snapshot?.catalogMeta?.usdIdrRate ?? 0;
  }

  function pacePrecision(): PacePrecision {
    return snapshot?.settings.pacePrecision ?? 2;
  }

  function money(rupiah: number): string {
    return formatMoney(rupiah, currencyCode(), usdIdrRate(), I18n);
  }

  function version(): string {
    return [
      dataSignal.Version(),
      uiSignal.Version(),
      App.Locale(),
      snapshot?.fetchedAt ?? 0,
      snapshot?.ready ? 1 : 0,
    ].join(".");
  }

  function settingsVersion(): string {
    return `${version()}.${apiKeyEditor.Version()}`;
  }

  function panelVersion(): string {
    return `${version()}.${searchEditor.Version()}`;
  }

  function tickVersion(): string {
    return `${version()}.${clockSignal.Version()}`;
  }

  function syncModelBadges(payload: SnapshotPayload): void {
    const badges: ModelBadge[] = payload.catalog.flatMap((model) =>
      model.discountPct === undefined
        ? []
        : [
            {
              providerId: "kenari",
              modelId: model.id,
              label: translate(payload.settings.language, "catalog.onDiscount", {
                pct: model.discountPct,
              }),
            },
          ],
    );
    Models.SetBadges(badges);
  }

  async function refreshSnapshot(): Promise<void> {
    if (disposed) return;
    if (refreshing) {
      refreshQueued = true;
      return;
    }
    refreshing = true;
    try {
      const res = await Server.RpcAsync<unknown>("ocku", "snapshot", {});
      if (disposed) return;
      const payload = res.ok ? readSnapshotPayload(res.json) : undefined;
      if (payload !== undefined) {
        snapshot = payload;
        syncModelBadges(payload);
        loadError = undefined;
        if (!defaultsApplied) {
          defaultsApplied = true;
          uiState.popoverRange = payload.settings.defaultPopoverRange;
          uiState.panelRange = payload.settings.defaultPanelRange;
          uiState.panelMetric = payload.settings.defaultPanelMetric;
          uiState.panelTab = payload.settings.defaultPanelTab;
          uiState.catalogView = payload.settings.defaultCatalogView;
        }
      } else if (res.ok) {
        loadError = t("error.badPayload");
      } else {
        loadError = res.error ?? t("error.http", { status: res.status });
      }
    } catch (err) {
      if (!disposed) loadError = err instanceof Error ? err.message : String(err);
    } finally {
      refreshing = false;
      dataSignal.Fire();
      if (refreshQueued && !disposed) {
        refreshQueued = false;
        void refreshSnapshot();
      }
    }
  }

  function refresh(): void {
    if (manualRefreshing) return;
    manualRefreshing = true;
    uiSignal.Fire();
    void (async () => {
      try {
        const res = await Server.RpcAsync<unknown>("ocku", "refresh", {});
        if (!res.ok) {
          Toast.Error(t("error.title"), res.error ?? t("error.http", { status: res.status }));
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        loadError = message;
        Toast.Error(t("error.title"), message);
      } finally {
        manualRefreshing = false;
        uiSignal.Fire();
      }
      await refreshSnapshot();
    })();
  }

  async function saveSettings(
    patch: SettingsPatchInput,
    successKey?: MessageKey,
  ): Promise<PublicSettings | undefined> {
    try {
      const res = await Server.RpcAsync<unknown>("ocku", "saveSettings", patch);
      const saved = res.ok ? readSettingsPayload(res.json) : undefined;
      if (saved === undefined) {
        Toast.Error(t("settings.failed"), res.error ?? t("error.http", { status: res.status }));
        return undefined;
      }
      if (patch.defaultPopoverRange !== undefined) {
        uiState.popoverRange = saved.defaultPopoverRange;
      }
      if (patch.defaultPanelRange !== undefined) uiState.panelRange = saved.defaultPanelRange;
      if (patch.defaultPanelMetric !== undefined) uiState.panelMetric = saved.defaultPanelMetric;
      if (patch.defaultPanelTab !== undefined) uiState.panelTab = saved.defaultPanelTab;
      if (patch.defaultCatalogView !== undefined) uiState.catalogView = saved.defaultCatalogView;
      if (successKey) Toast.Success(translate(saved.language, successKey));
      await refreshSnapshot();
      return saved;
    } catch (err) {
      Toast.Error(t("settings.failed"), err instanceof Error ? err.message : String(err));
      return undefined;
    }
  }

  async function updateModels(): Promise<void> {
    if (updatingModels) return;
    const count = snapshot?.catalog.length ?? 0;
    const confirmed = await Dialog.ConfirmAsync({
      title: t("catalog.confirmTitle"),
      body: t("catalog.confirmBody", { count }),
      destructive: true,
      confirmLabel: t("catalog.confirm"),
      cancelLabel: t("catalog.cancel"),
    });
    if (!confirmed) return;
    updatingModels = true;
    uiSignal.Fire();
    try {
      const res = await Server.RpcAsync<unknown>("ocku", "updateModels", {});
      const count = res.ok ? readModelCount(res.json) : undefined;
      if (count !== undefined) {
        Toast.Success(t("catalog.updated"), t("catalog.updatedDesc", { count }));
      } else {
        Toast.Error(t("catalog.failed"), res.error ?? t("error.http", { status: res.status }));
      }
    } catch (err) {
      Toast.Error(t("catalog.failed"), err instanceof Error ? err.message : String(err));
    } finally {
      updatingModels = false;
      uiSignal.Fire();
    }
  }

  function markNotificationsSeen(): void {
    void (async () => {
      try {
        await Server.RpcAsync("ocku", "markNotificationsSeen", {});
      } catch (err) {
        console.warn("[ocku] markNotificationsSeen failed", err);
      }
      await refreshSnapshot();
    })();
  }

  // Initial load, then follow the server's push events and reconnect signal.
  void refreshSnapshot();
  Server.Connected.Connect((connected) => {
    if (connected) void refreshSnapshot();
  });
  Server.OnEvent("rpc.ocku.", { allServers: true }).Connect((event) => {
    if (event.type === "rpc.ocku.dataChanged") void refreshSnapshot();
  });

  // Countdown ticker: the host's cooperative clock, not wall-clock timers.
  const ticker = task.spawn(async () => {
    while (!disposed) {
      await task.wait(1);
      if (disposed) break;
      clockSignal.Fire();
    }
  });

  ctx.Disposing.Connect(() => {
    disposed = true;
    Models.SetBadges([]);
    task.cancel(ticker);
  });

  return {
    context: {
      composer: Composer,
      toast: Toast,
      dialog: Dialog,
      popover: Popover,
      system: System,
      app: App,
      layout: Layout,
      i18n: I18n,
      sessions: Sessions,
      apiKeyEditor,
      searchEditor,
      snapshot: () => snapshot,
      loadError: () => loadError,
      now: () => Date.now(),
      language,
      t,
      money,
      currencyCode,
      pacePrecision,
      usdIdrRate,
      version,
      settingsVersion,
      panelVersion,
      tickVersion,
      uiState,
      fireUi: () => {
        uiSignal.Fire();
      },
      refresh,
      saveSettings,
      updateModels,
      isUpdatingModels: () => updatingModels,
      isRefreshing: () => manualRefreshing,
      markNotificationsSeen,
    },
  };
}

/** Human "updated …" line for a fetched timestamp. */
export function updatedLabel(app: AppContext, fetchedAt: number | undefined): string {
  if (!fetchedAt || fetchedAt <= 0) return "";
  const elapsed = app.now() - fetchedAt;
  if (elapsed < 60_000) return app.t("updated.justNow");
  return app.t("updated.ago", { when: formatElapsedSince(fetchedAt, app.now(), app.language()) });
}
