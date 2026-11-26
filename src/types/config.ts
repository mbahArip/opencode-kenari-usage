import { Schema } from "effect";

export const KenariConfig = Schema.Struct({
  apiKey: Schema.String,
  refreshSeconds: Schema.optional(Schema.Number),
  usageRange: Schema.optional(
    Schema.Union([Schema.Literal("today"), Schema.Literal("7d"), Schema.Literal("30d")]),
  ),
  pill: Schema.optional(
    Schema.Array(Schema.Struct({ match: Schema.String, label: Schema.String })),
  ),
  rates: Schema.optional(
    Schema.Struct({ fallback: Schema.optional(Schema.Record(Schema.String, Schema.Number)) }),
  ),
  colors: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  modelColors: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});

export type KenariConfig = typeof KenariConfig.Type;
export type UsageRange = NonNullable<KenariConfig["usageRange"]>;
