import { Schema } from "effect";
import {
  DEFAULT_SETTINGS,
  MAX_REFRESH_SECONDS,
  MIN_REFRESH_SECONDS,
  type PublicSettings,
  type Settings,
  SettingsPatch,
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

export function applySettingsPatch(base: Settings, patch: SettingsPatch): Settings {
  const trimmed = patch.apiKey?.trim();
  return {
    apiKey: patch.clearApiKey === true ? "" : trimmed ? trimmed : base.apiKey,
    language: patch.language ?? base.language,
    currency: patch.currency ?? base.currency,
    refreshSeconds: clampRefresh(patch.refreshSeconds ?? base.refreshSeconds),
    quotaAlerts: patch.quotaAlerts ?? base.quotaAlerts,
  };
}

export function parseSettings(raw: unknown): Settings {
  if (raw === undefined) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = Schema.decodeUnknownSync(SettingsPatch)(raw);
    return applySettingsPatch(DEFAULT_SETTINGS, parsed);
  } catch (err) {
    console.warn("[ockq] stored settings unreadable, using defaults", err);
    return { ...DEFAULT_SETTINGS };
  }
}

export function publicSettings(settings: Settings): PublicSettings {
  const key = settings.apiKey;
  const preview =
    key.length > 7 ? `${key.slice(0, 3)}…${key.slice(-4)}` : key.length > 0 ? "••••" : "";
  return {
    hasApiKey: key.length > 0,
    apiKeyPreview: preview,
    language: settings.language,
    currency: settings.currency,
    refreshSeconds: settings.refreshSeconds,
    quotaAlerts: settings.quotaAlerts,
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
    refreshSeconds: settings.refreshSeconds,
    quotaAlerts: settings.quotaAlerts,
  });
}
