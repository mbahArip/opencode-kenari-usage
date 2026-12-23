import { Schema } from "effect";

export const Language = Schema.Literals(["en", "id"]);
export type Language = typeof Language.Type;

export const CurrencyPreference = Schema.Literals(["system", "USD", "IDR"]);
export type CurrencyPreference = typeof CurrencyPreference.Type;

export const Settings = Schema.Struct({
  apiKey: Schema.String,
  language: Language,
  currency: CurrencyPreference,
  refreshSeconds: Schema.Number,
  quotaAlerts: Schema.Boolean,
});

export type Settings = typeof Settings.Type;

export const DEFAULT_SETTINGS: Settings = {
  apiKey: "",
  language: "en",
  currency: "system",
  refreshSeconds: 45,
  quotaAlerts: true,
};

export const MIN_REFRESH_SECONDS = 15;
export const MAX_REFRESH_SECONDS = 300;

export const SettingsPatch = Schema.Struct({
  apiKey: Schema.optional(Schema.String),
  clearApiKey: Schema.optional(Schema.Boolean),
  language: Schema.optional(Language),
  currency: Schema.optional(CurrencyPreference),
  refreshSeconds: Schema.optional(Schema.Number),
  quotaAlerts: Schema.optional(Schema.Boolean),
});

export type SettingsPatch = typeof SettingsPatch.Type;

/** Public projection sent to the GUI: the key itself never leaves the server. */
export interface PublicSettings {
  readonly hasApiKey: boolean;
  readonly apiKeyPreview: string;
  readonly language: Language;
  readonly currency: CurrencyPreference;
  readonly refreshSeconds: number;
  readonly quotaAlerts: boolean;
}
