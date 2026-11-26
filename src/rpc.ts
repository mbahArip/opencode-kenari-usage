// ponytail: JSON Schema literals for Rpc.define — Effect's toJsonSchemaDocument
// emits keywords the OC server rejects. Effect schemas here are decode-only.
import { Rpc } from "@opencode/plugin/rpc";
import { Schema } from "effect";

// ── Effect schemas (used only for decoding RPC responses in the GUI) ─────────

const PlanStatSchema = Schema.Struct({
  label: Schema.String,
  display: Schema.String,
  percent: Schema.optional(Schema.Number),
  resetAt: Schema.optional(Schema.String),
});

const PlanSchema = Schema.Struct({
  title: Schema.String,
  name: Schema.optional(Schema.String),
  endsAt: Schema.optional(Schema.String),
  stats: Schema.optional(Schema.Array(PlanStatSchema)),
});

const QuotaWindowSchema = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  section: Schema.String,
  account: Schema.optional(Schema.String),
  title: Schema.String,
  used: Schema.Number,
  limit: Schema.optional(Schema.Number),
  remaining: Schema.optional(Schema.Number),
  percent: Schema.optional(Schema.Number),
  resetAt: Schema.optional(Schema.String),
  currency: Schema.String,
  display: Schema.String,
});

const PillChipSchema = Schema.Struct({
  key: Schema.String,
  label: Schema.String,
  percent: Schema.optional(Schema.Number),
  resetAt: Schema.optional(Schema.String),
});

const KenariSnapshotSchema = Schema.Struct({
  quotas: Schema.Array(QuotaWindowSchema),
  pill: Schema.Array(PillChipSchema),
  usageRange: Schema.Union([Schema.Literal("today"), Schema.Literal("7d"), Schema.Literal("30d")]),
  plan: Schema.optional(PlanSchema),
  error: Schema.optional(Schema.String),
});

const ModelUsageSchema = Schema.Struct({
  cost: Schema.Number,
  tokens: Schema.Number,
  input: Schema.Number,
  output: Schema.Number,
  reasoning: Schema.Number,
  cache: Schema.Number,
  sessions: Schema.Number,
});

const UsageSliceSchema = Schema.Struct({
  sessions: Schema.Number,
  cost: Schema.Number,
  tokens: Schema.Number,
  input: Schema.Number,
  output: Schema.Number,
  reasoning: Schema.Number,
  cache: Schema.Number,
  byModel: Schema.Record(Schema.String, ModelUsageSchema),
});

const UsageSummarySchema = Schema.Struct({
  today: UsageSliceSchema,
  last7d: UsageSliceSchema,
  last30d: UsageSliceSchema,
});

export const SnapshotOutputSchema = Schema.Struct({
  usage: UsageSummarySchema,
  kenari: KenariSnapshotSchema,
  colors: Schema.Record(Schema.String, Schema.String),
  modelColors: Schema.Record(Schema.String, Schema.String),
  providerNames: Schema.Record(Schema.String, Schema.String),
  errors: Schema.Array(Schema.String),
  fetchedAt: Schema.Number,
  refreshSeconds: Schema.Number,
});

// ── JSON Schema (wire contract, used in Rpc.define) ───────────────────────────

const num = { type: "number" } as const;
const str = { type: "string" } as const;

const planStatDoc = {
  type: "object",
  properties: { label: str, display: str, percent: num, resetAt: str },
  required: ["label", "display"],
  additionalProperties: false,
} as const;

const quotaWindowDoc = {
  type: "object",
  properties: {
    id: str,
    key: str,
    section: str,
    account: str,
    title: str,
    used: num,
    limit: num,
    remaining: num,
    percent: num,
    resetAt: str,
    currency: str,
    display: str,
  },
  required: ["id", "key", "section", "title", "used", "currency", "display"],
  additionalProperties: false,
} as const;

const pillChipDoc = {
  type: "object",
  properties: { key: str, label: str, percent: num, resetAt: str },
  required: ["key", "label"],
  additionalProperties: false,
} as const;

const kenariSnapshotDoc = {
  type: "object",
  properties: {
    quotas: { type: "array", items: quotaWindowDoc },
    pill: { type: "array", items: pillChipDoc },
    usageRange: str,
    plan: {
      type: "object",
      properties: {
        title: str,
        name: str,
        endsAt: str,
        stats: { type: "array", items: planStatDoc },
      },
      required: ["title"],
      additionalProperties: false,
    },
    error: str,
  },
  required: ["quotas", "pill", "usageRange"],
  additionalProperties: false,
} as const;

const modelUsageDoc = {
  type: "object",
  properties: {
    cost: num,
    tokens: num,
    input: num,
    output: num,
    reasoning: num,
    cache: num,
    sessions: num,
  },
  required: ["cost", "tokens", "input", "output", "reasoning", "cache", "sessions"],
  additionalProperties: false,
} as const;

const usageSliceDoc = {
  type: "object",
  properties: {
    sessions: num,
    cost: num,
    tokens: num,
    input: num,
    output: num,
    reasoning: num,
    cache: num,
    byModel: { type: "object", additionalProperties: modelUsageDoc },
  },
  required: ["sessions", "cost", "tokens", "input", "output", "reasoning", "cache", "byModel"],
  additionalProperties: false,
} as const;

export const Kenari = Rpc.define({
  id: "ockq.snapshot",
  methods: {
    snapshot: {
      input: { type: "object", properties: {}, additionalProperties: false },
      output: {
        type: "object",
        properties: {
          usage: {
            type: "object",
            properties: { today: usageSliceDoc, last7d: usageSliceDoc, last30d: usageSliceDoc },
            required: ["today", "last7d", "last30d"],
            additionalProperties: false,
          },
          kenari: kenariSnapshotDoc,
          colors: { type: "object", additionalProperties: str },
          modelColors: { type: "object", additionalProperties: str },
          providerNames: { type: "object", additionalProperties: str },
          errors: { type: "array", items: str },
          fetchedAt: num,
          refreshSeconds: num,
        },
        required: [
          "usage",
          "kenari",
          "colors",
          "modelColors",
          "providerNames",
          "errors",
          "fetchedAt",
          "refreshSeconds",
        ],
        additionalProperties: false,
      },
    },
  },
  events: {},
});
