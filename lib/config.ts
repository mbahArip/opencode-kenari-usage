import { Schema } from "effect";
import {
  type CatalogView,
  DEFAULT_SETTINGS,
  type IndicatorDirection,
  type IndicatorStyle,
  MAX_REFRESH_SECONDS,
  MIN_REFRESH_SECONDS,
  type PacePrecision,
  type PanelMetric,
  type PanelRange,
  type PanelTab,
  type PopoverRange,
  type PublicSettings,
  type Settings,
  type SettingsPatch,
  StoredSettingsPatch,
} from "../types/config.js";

const SETTINGS_KEY = "settings";

export interface SettingsStore {
  get(key: string): Promise<Schema.Json | undefined>;
  set(key: string, value: Schema.Json): Promise<void>;
}

function clampRefresh(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_SETTINGS.refreshSeconds;
  return Math.min(MAX_REFRESH_SECONDS, Math.max(MIN_REFRESH_SECONDS, Math.round(seconds)));
}

function asIndicator(value: string | undefined, fallback: IndicatorStyle): IndicatorStyle {
  return value === "ring" || value === "bar" ? value : fallback;
}

function asIndicatorDirection(
  value: string | undefined,
  fallback: IndicatorDirection,
): IndicatorDirection {
  return value === "used" || value === "remaining" ? value : fallback;
}

function asPacePrecision(value: number | undefined, fallback: PacePrecision): PacePrecision {
  return value === 1 || value === 2 ? value : fallback;
}

function asCatalogView(value: string | undefined, fallback: CatalogView): CatalogView {
  return value === "table" || value === "rows" ? value : fallback;
}

function asPanelMetric(value: string | undefined, fallback: PanelMetric): PanelMetric {
  return value === "requests" || value === "cost" ? value : fallback;
}

function asPanelRange(value: string | undefined, fallback: PanelRange): PanelRange {
  return value === "today" || value === "7d" || value === "30d" ? value : fallback;
}

function asPopoverRange(value: string | undefined, fallback: PopoverRange): PopoverRange {
  return value === "today" || value === "24h" || value === "7d" || value === "30d"
    ? value
    : fallback;
}

function asPanelTab(value: string | undefined, fallback: PanelTab): PanelTab {
  return value === "usage" || value === "models" ? value : fallback;
}

export function applySettingsPatch(base: Settings, patch: SettingsPatch): Settings {
  const trimmed = patch.apiKey?.trim();
  return {
    apiKey: patch.clearApiKey === true ? "" : trimmed ? trimmed : base.apiKey,
    language: patch.language ?? base.language,
    currency: patch.currency ?? base.currency,
    indicator: patch.indicator ?? base.indicator,
    indicatorDirection: patch.indicatorDirection ?? base.indicatorDirection,
    pacePrecision: patch.pacePrecision ?? base.pacePrecision,
    refreshSeconds: clampRefresh(patch.refreshSeconds ?? base.refreshSeconds),
    defaultCatalogView: patch.defaultCatalogView ?? base.defaultCatalogView,
    defaultPanelMetric: patch.defaultPanelMetric ?? base.defaultPanelMetric,
    defaultPanelRange: patch.defaultPanelRange ?? base.defaultPanelRange,
    defaultPopoverRange: patch.defaultPopoverRange ?? base.defaultPopoverRange,
    defaultPanelTab: patch.defaultPanelTab ?? base.defaultPanelTab,
  };
}

export function parseSettings(raw: unknown): Settings {
  if (raw === undefined) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = Schema.decodeUnknownSync(StoredSettingsPatch)(raw);
    return applySettingsPatch(DEFAULT_SETTINGS, {
      ...(parsed.apiKey === undefined ? {} : { apiKey: parsed.apiKey }),
      ...(parsed.clearApiKey === undefined ? {} : { clearApiKey: parsed.clearApiKey }),
      ...(parsed.language === undefined ? {} : { language: parsed.language }),
      ...(parsed.currency === undefined ? {} : { currency: parsed.currency }),
      indicator: asIndicator(parsed.indicator, DEFAULT_SETTINGS.indicator),
      indicatorDirection: asIndicatorDirection(
        parsed.indicatorDirection,
        DEFAULT_SETTINGS.indicatorDirection,
      ),
      pacePrecision: asPacePrecision(parsed.pacePrecision, DEFAULT_SETTINGS.pacePrecision),
      ...(parsed.refreshSeconds === undefined ? {} : { refreshSeconds: parsed.refreshSeconds }),
      defaultCatalogView: asCatalogView(
        parsed.defaultCatalogView,
        DEFAULT_SETTINGS.defaultCatalogView,
      ),
      defaultPanelMetric: asPanelMetric(
        parsed.defaultPanelMetric,
        DEFAULT_SETTINGS.defaultPanelMetric,
      ),
      defaultPanelRange: asPanelRange(parsed.defaultPanelRange, DEFAULT_SETTINGS.defaultPanelRange),
      defaultPopoverRange: asPopoverRange(
        parsed.defaultPopoverRange,
        DEFAULT_SETTINGS.defaultPopoverRange,
      ),
      defaultPanelTab: asPanelTab(parsed.defaultPanelTab, DEFAULT_SETTINGS.defaultPanelTab),
    });
  } catch (err) {
    console.warn("[ocku] stored settings unreadable, using defaults", err);
    return { ...DEFAULT_SETTINGS };
  }
}

export function publicSettings(settings: Settings): PublicSettings {
  const key = settings.apiKey;
  let preview = "";
  if (key.length > 7) {
    preview = `${key.slice(0, 3)}…${key.slice(-4)}`;
  } else if (key.length > 0) {
    preview = "••••";
  }
  return {
    hasApiKey: key.length > 0,
    apiKeyPreview: preview,
    language: settings.language,
    currency: settings.currency,
    indicator: settings.indicator,
    indicatorDirection: settings.indicatorDirection,
    pacePrecision: settings.pacePrecision,
    refreshSeconds: settings.refreshSeconds,
    defaultCatalogView: settings.defaultCatalogView,
    defaultPanelMetric: settings.defaultPanelMetric,
    defaultPanelRange: settings.defaultPanelRange,
    defaultPopoverRange: settings.defaultPopoverRange,
    defaultPanelTab: settings.defaultPanelTab,
  };
}

export async function loadSettings(storage: SettingsStore): Promise<Settings> {
  return parseSettings(await storage.get(SETTINGS_KEY));
}

export async function saveSettings(storage: SettingsStore, settings: Settings): Promise<void> {
  await storage.set(SETTINGS_KEY, {
    apiKey: settings.apiKey,
    language: settings.language,
    currency: settings.currency,
    indicator: settings.indicator,
    indicatorDirection: settings.indicatorDirection,
    pacePrecision: settings.pacePrecision,
    refreshSeconds: settings.refreshSeconds,
    defaultCatalogView: settings.defaultCatalogView,
    defaultPanelMetric: settings.defaultPanelMetric,
    defaultPanelRange: settings.defaultPanelRange,
    defaultPopoverRange: settings.defaultPopoverRange,
    defaultPanelTab: settings.defaultPanelTab,
  });
}
