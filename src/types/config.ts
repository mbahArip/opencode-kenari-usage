import { Schema } from "effect";

export const KenariConfig = Schema.Struct({
  apiKey: Schema.String,
  refreshSeconds: Schema.optional(Schema.Number),
  rates: Schema.optional(
    Schema.Struct({ fallback: Schema.optional(Schema.Record(Schema.String, Schema.Number)) }),
  ),
  colors: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  modelColors: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});

export type KenariConfig = typeof KenariConfig.Type;
