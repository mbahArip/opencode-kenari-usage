// ponytail: JSON Schema literals for Rpc.define — Effect's toJsonSchemaDocument
// emits keywords the OC server rejects. The GUI reads plain JSON; the legacy
// contract mirrors the snapshot output so old decode helpers keep compiling.
import { Rpc } from "@opencode/plugin/rpc";
import { Schema } from "effect";

// ── Effect schemas (used only for decoding RPC responses in tests) ─────────

const QuotaWindowSchema = Schema.Struct({
  budgetRp: Schema.Number,
  usedRp: Schema.Number,
  remainingRp: Schema.Number,
  usedFrac: Schema.Number,
  resetsAt: Schema.optional(Schema.String),
});

const UsageModelSchema = Schema.Struct({
  model: Schema.String,
  requests: Schema.Number,
  input: Schema.Number,
  tokens: Schema.Number,
  cached: Schema.Number,
  costRp: Schema.Number,
  catalogRp: Schema.Number,
});

const UsageBlockSchema = Schema.Struct({
  requests: Schema.Number,
  input: Schema.Number,
  tokens: Schema.Number,
  cached: Schema.Number,
  costRp: Schema.Number,
  catalogRp: Schema.Number,
  byModel: Schema.Array(UsageModelSchema),
});

const KenariPlanSchema = Schema.Struct({
  name: Schema.optional(Schema.String),
  endsAt: Schema.optional(Schema.String),
  alertPct: Schema.optional(Schema.Number),
  windows: Schema.Struct({
    week: Schema.optional(QuotaWindowSchema),
    month: Schema.optional(QuotaWindowSchema),
  }),
  weeklyReset: Schema.optional(
    Schema.Struct({
      available: Schema.Boolean,
      refillRp: Schema.Number,
      reason: Schema.optional(Schema.String),
    }),
  ),
});

const KenariCouponSchema = Schema.Struct({
  name: Schema.optional(Schema.String),
  expiresAt: Schema.optional(Schema.String),
  remainingRp: Schema.optional(Schema.Number),
});

const UsagePointSchema = Schema.Struct({
  label: Schema.String,
  at: Schema.optional(Schema.Number),
  requests: Schema.Number,
  costRp: Schema.Number,
  catalogRp: Schema.optional(Schema.Number),
});

const KenariSeriesSchema = Schema.Struct({
  today: Schema.optional(Schema.Array(UsagePointSchema)),
  "24h": Schema.optional(Schema.Array(UsagePointSchema)),
  "7d": Schema.optional(Schema.Array(UsagePointSchema)),
  "30d": Schema.optional(Schema.Array(UsagePointSchema)),
});

const KenariBalanceSchema = Schema.Struct({
  balanceRp: Schema.Number,
  availableRp: Schema.Number,
  reservedRp: Schema.Number,
});

const KenariUsageSchema = Schema.Struct({
  today: Schema.optional(UsageBlockSchema),
  "24h": Schema.optional(UsageBlockSchema),
  "7d": Schema.optional(UsageBlockSchema),
  "30d": Schema.optional(UsageBlockSchema),
});

const KenariViewSchema = Schema.Struct({
  plan: Schema.optional(KenariPlanSchema),
  coupon: Schema.optional(KenariCouponSchema),
  balance: Schema.optional(KenariBalanceSchema),
  usage: Schema.optional(KenariUsageSchema),
  series: Schema.optional(KenariSeriesSchema),
  modelNames: Schema.optional(Schema.Record(Schema.String, Schema.String)),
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
  kenari: KenariViewSchema,
  colors: Schema.Record(Schema.String, Schema.String),
  modelColors: Schema.Record(Schema.String, Schema.String),
  providerNames: Schema.Record(Schema.String, Schema.String),
  errors: Schema.Array(Schema.String),
  fetchedAt: Schema.Number,
  refreshSeconds: Schema.Number,
});

// ── JSON Schema (wire contract for the legacy id) ───────────────────────────

const num = { type: "number" } as const;
const str = { type: "string" } as const;

const quotaWindowDoc = {
  type: "object",
  properties: { budgetRp: num, usedRp: num, remainingRp: num, usedFrac: num, resetsAt: str },
  required: ["budgetRp", "usedRp", "remainingRp", "usedFrac"],
  additionalProperties: false,
} as const;

const usageModelDoc = {
  type: "object",
  properties: {
    model: str,
    requests: num,
    input: num,
    tokens: num,
    cached: num,
    costRp: num,
    catalogRp: num,
  },
  required: ["model", "requests", "input", "tokens", "cached", "costRp", "catalogRp"],
  additionalProperties: false,
} as const;

const usageBlockDoc = {
  type: "object",
  properties: {
    requests: num,
    input: num,
    tokens: num,
    cached: num,
    costRp: num,
    catalogRp: num,
    byModel: { type: "array", items: usageModelDoc },
  },
  required: ["requests", "input", "tokens", "cached", "costRp", "catalogRp", "byModel"],
  additionalProperties: false,
} as const;

const weeklyResetDoc = {
  type: "object",
  properties: {
    available: { type: "boolean" },
    refillRp: num,
    reason: str,
  },
  required: ["available", "refillRp"],
  additionalProperties: false,
} as const;

const kenariPlanDoc = {
  type: "object",
  properties: {
    name: str,
    endsAt: str,
    alertPct: num,
    windows: {
      type: "object",
      properties: { week: quotaWindowDoc, month: quotaWindowDoc },
      additionalProperties: false,
    },
    weeklyReset: weeklyResetDoc,
  },
  required: ["windows"],
  additionalProperties: false,
} as const;

const kenariCouponDoc = {
  type: "object",
  properties: { name: str, expiresAt: str, remainingRp: num },
  additionalProperties: false,
} as const;

const kenariBalanceDoc = {
  type: "object",
  properties: { balanceRp: num, availableRp: num, reservedRp: num },
  required: ["balanceRp", "availableRp", "reservedRp"],
  additionalProperties: false,
} as const;

const usagePointDoc = {
  type: "object",
  properties: { label: str, at: num, requests: num, costRp: num, catalogRp: num },
  required: ["label", "requests", "costRp"],
  additionalProperties: false,
} as const;

const kenariSeriesDoc = {
  type: "object",
  properties: {
    today: { type: "array", items: usagePointDoc },
    "24h": { type: "array", items: usagePointDoc },
    "7d": { type: "array", items: usagePointDoc },
    "30d": { type: "array", items: usagePointDoc },
  },
  additionalProperties: false,
} as const;

const kenariUsageDoc = {
  type: "object",
  properties: {
    today: usageBlockDoc,
    "24h": usageBlockDoc,
    "7d": usageBlockDoc,
    "30d": usageBlockDoc,
  },
  additionalProperties: false,
} as const;

const kenariViewDoc = {
  type: "object",
  properties: {
    plan: kenariPlanDoc,
    coupon: kenariCouponDoc,
    balance: kenariBalanceDoc,
    usage: kenariUsageDoc,
    series: kenariSeriesDoc,
    modelNames: { type: "object", additionalProperties: str },
    error: str,
  },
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
  id: "ocku.snapshot",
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
          kenari: kenariViewDoc,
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

// ── New plugin RPC (id "ocku") ─────────────────────────────────────────────

const bool = { type: "boolean" } as const;
const obj = { type: "object", additionalProperties: true } as const;

const emptyInput = {
  type: "object",
  properties: {},
  additionalProperties: false,
} as const;

const settingsOutput = {
  type: "object",
  properties: {
    hasApiKey: bool,
    apiKeyPreview: str,
    language: { type: "string", enum: ["en", "id"] },
    currency: { type: "string", enum: ["system", "USD", "IDR"] },
    indicator: { type: "string", enum: ["ring", "bar"] },
    indicatorDirection: { type: "string", enum: ["used", "remaining"] },
    pacePrecision: { type: "number", enum: [1, 2] },
    refreshSeconds: num,
    defaultCatalogView: { type: "string", enum: ["table", "rows"] },
    defaultPanelMetric: { type: "string", enum: ["requests", "cost"] },
    defaultPanelRange: { type: "string", enum: ["today", "7d", "30d"] },
    defaultPopoverRange: { type: "string", enum: ["today", "24h", "7d", "30d"] },
    defaultPanelTab: { type: "string", enum: ["usage", "models"] },
  },
  required: [
    "hasApiKey",
    "apiKeyPreview",
    "language",
    "currency",
    "indicator",
    "indicatorDirection",
    "pacePrecision",
    "refreshSeconds",
    "defaultCatalogView",
    "defaultPanelMetric",
    "defaultPanelRange",
    "defaultPopoverRange",
    "defaultPanelTab",
  ],
  additionalProperties: false,
} as const;

export const Ockq = Rpc.define({
  id: "ocku",
  methods: {
    snapshot: {
      input: emptyInput,
      output: {
        type: "object",
        properties: {
          ready: bool,
          version: str,
          fetchedAt: num,
          quotaFetchedAt: num,
          seriesFetchedAt: num,
          errors: { type: "array", items: str },
          settings: obj,
          plan: obj,
          coupon: obj,
          balance: obj,
          usage: obj,
          usageMeta: obj,
          series: obj,
          localUsage: obj,
          catalog: { type: "array", items: obj },
          notifications: obj,
          catalogMeta: obj,
        },
        required: [
          "ready",
          "fetchedAt",
          "quotaFetchedAt",
          "seriesFetchedAt",
          "errors",
          "settings",
          "usage",
          "series",
          "localUsage",
          "catalog",
          "notifications",
        ],
        additionalProperties: false,
      },
    },
    getSettings: {
      input: emptyInput,
      output: settingsOutput,
    },
    saveSettings: {
      input: {
        type: "object",
        properties: {
          apiKey: str,
          clearApiKey: bool,
          language: { type: "string", enum: ["en", "id"] },
          currency: { type: "string", enum: ["system", "USD", "IDR"] },
          indicator: { type: "string", enum: ["ring", "bar"] },
          indicatorDirection: { type: "string", enum: ["used", "remaining"] },
          pacePrecision: { type: "number", enum: [1, 2] },
          refreshSeconds: num,
          defaultCatalogView: { type: "string", enum: ["table", "rows"] },
          defaultPanelMetric: { type: "string", enum: ["requests", "cost"] },
          defaultPanelRange: { type: "string", enum: ["today", "7d", "30d"] },
          defaultPopoverRange: { type: "string", enum: ["today", "24h", "7d", "30d"] },
          defaultPanelTab: { type: "string", enum: ["usage", "models"] },
        },
        additionalProperties: false,
      },
      output: settingsOutput,
    },
    refresh: {
      input: emptyInput,
      output: {
        type: "object",
        properties: { ok: bool },
        required: ["ok"],
        additionalProperties: false,
      },
    },
    updateModels: {
      input: emptyInput,
      output: {
        type: "object",
        properties: { count: num },
        required: ["count"],
        additionalProperties: false,
      },
    },
    markNotificationsSeen: {
      input: emptyInput,
      output: {
        type: "object",
        properties: { ok: bool },
        required: ["ok"],
        additionalProperties: false,
      },
    },
  },
  events: {
    dataChanged: {
      schema: {
        type: "object",
        properties: { at: num },
        required: ["at"],
        additionalProperties: false,
      },
    },
  },
});
