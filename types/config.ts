import { Schema } from "effect";

export const Language = Schema.Literals(["en", "id"]);
export type Language = typeof Language.Type;

export const CurrencyPreference = Schema.Literals(["system", "USD", "IDR"]);
export type CurrencyPreference = typeof CurrencyPreference.Type;

export const IndicatorStyle = Schema.Literals(["ring", "bar"]);
export type IndicatorStyle = typeof IndicatorStyle.Type;

export const IndicatorDirection = Schema.Literals(["used", "remaining"]);
export type IndicatorDirection = typeof IndicatorDirection.Type;

export const PacePrecision = Schema.Literals([1, 2]);
export type PacePrecision = typeof PacePrecision.Type;

export const Settings = Schema.Struct({
  apiKey: Schema.String,
  language: Language,
  currency: CurrencyPreference,
  indicator: IndicatorStyle,
  indicatorDirection: IndicatorDirection,
  pacePrecision: PacePrecision,
  refreshSeconds: Schema.Number,
  quotaAlerts: Schema.Boolean,
});

export type Settings = typeof Settings.Type;

export const DEFAULT_SETTINGS: Settings = {
  apiKey: "",
  language: "en",
  currency: "system",
  indicator: "ring",
  indicatorDirection: "remaining",
  pacePrecision: 2,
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
  indicator: Schema.optional(IndicatorStyle),
  indicatorDirection: Schema.optional(IndicatorDirection),
  pacePrecision: Schema.optional(PacePrecision),
  refreshSeconds: Schema.optional(Schema.Number),
  quotaAlerts: Schema.optional(Schema.Boolean),
});

export type SettingsPatch = typeof SettingsPatch.Type;

/** Stored settings may hold retired values (e.g. the old `gauge` indicator); read them leniently. */
export const StoredSettingsPatch = Schema.Struct({
  apiKey: Schema.optional(Schema.String),
  clearApiKey: Schema.optional(Schema.Boolean),
  language: Schema.optional(Language),
  currency: Schema.optional(CurrencyPreference),
  indicator: Schema.optional(Schema.String),
  indicatorDirection: Schema.optional(Schema.String),
  pacePrecision: Schema.optional(Schema.Number),
  refreshSeconds: Schema.optional(Schema.Number),
  quotaAlerts: Schema.optional(Schema.Boolean),
});

/** Public projection sent to the GUI: the key itself never leaves the server. */
export interface PublicSettings {
  readonly hasApiKey: boolean;
  readonly apiKeyPreview: string;
  readonly language: Language;
  readonly currency: CurrencyPreference;
  readonly indicator: IndicatorStyle;
  readonly indicatorDirection: IndicatorDirection;
  readonly pacePrecision: PacePrecision;
  readonly refreshSeconds: number;
  readonly quotaAlerts: boolean;
}
