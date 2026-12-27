import { Model, Provider } from "@opencode/plugin";
import { Schema } from "effect";
import type { CatalogData, CatalogModel } from "../types/index.js";

const PROVIDER_ID = "kenari";
const BASE_URL = "https://kenari.id/v1";
const DEFAULT_CONTEXT = 128_000;
const DEFAULT_OUTPUT = 16_384;

export interface BuiltProvider {
  readonly info: Provider.Info;
  readonly models: ReadonlyArray<Model.Info>;
}

function usdPerMillion(rpPerMillion: number, usdIdrRate: number): number {
  if (!Number.isFinite(rpPerMillion) || !Number.isFinite(usdIdrRate) || usdIdrRate <= 0) return 0;
  return rpPerMillion / usdIdrRate;
}

function buildModel(providerID: Provider.ID, model: CatalogModel, usdIdrRate: number): Model.Info {
  const base = Model.Info.default(providerID, Model.ID.make(model.id));
  const context = model.contextLength ?? DEFAULT_CONTEXT;
  const output = model.maxOutputTokens ?? Math.min(context, DEFAULT_OUTPUT);
  const input = usdPerMillion(model.pricing.inputPerM, usdIdrRate);
  const outputCost = usdPerMillion(model.pricing.outputPerM, usdIdrRate);
  const cacheRead = usdPerMillion(model.pricing.cacheReadPerM ?? 0, usdIdrRate);
  const cacheWrite = usdPerMillion(model.pricing.cacheWritePerM ?? 0, usdIdrRate);
  const cost = Schema.decodeUnknownSync(Model.Cost)(
    model.free
      ? { input: 0, output: 0, cache: { read: 0, write: 0 } }
      : { input, output: outputCost, cache: { read: cacheRead, write: cacheWrite } },
  );
  const variants = model.reasoningOptions.map((level) => ({
    id: Model.VariantID.make(level),
    settings: { reasoningEffort: level },
  }));
  return {
    ...base,
    name: model.name,
    status: model.sunsetAt ? "deprecated" : "active",
    cost: [cost],
    limit: { context, output },
    capabilities: {
      tools: model.toolCall,
      input: model.inputModalities.length > 0 ? [...model.inputModalities] : ["text"],
      output: model.outputModalities.length > 0 ? [...model.outputModalities] : ["text"],
    },
    variants,
  };
}

export function buildProvider(catalog: CatalogData, apiKey: string): BuiltProvider {
  const providerID = Provider.ID.make(PROVIDER_ID);
  const base = Provider.Info.empty(providerID);
  const info: Provider.Info = {
    ...base,
    name: "kenari",
    activation: "enabled",
    package: "@opencode/ai/providers/openai-compatible",
    settings: {
      baseURL: BASE_URL,
      ...(apiKey ? { apiKey } : {}),
    },
  };
  const models = catalog.models.map((model) => buildModel(providerID, model, catalog.usdIdrRate));
  return { info, models };
}

/**
 * Merges catalog models over an existing inventory, preserving user-defined
 * entries (e.g. `route/<name>` or `byok/<provider>/<model>` ids from
 * opencode.json) whose ids are absent from the catalog. On id collision the
 * catalog model wins, since sync means "catalog is the source of truth".
 */
export function mergeModels(
  fresh: ReadonlyArray<Model.Info>,
  existing: ReadonlyMap<string, Model.Info> | ReadonlyArray<Model.Info>,
): Model.Info[] {
  const freshIds = new Set(fresh.map((model) => String(model.id)));
  const kept = (existing instanceof Map ? [...existing.values()] : [...existing]).filter(
    (model) => !freshIds.has(String(model.id)),
  );
  return [...fresh, ...kept];
}
