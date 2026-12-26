import type { Schema } from "effect";
import type { CatalogData, ReasoningOption } from "../types/snapshot.js";
import { REASONING_OPTIONS } from "../types/snapshot.js";
import type { SettingsStore } from "./config.js";
import { getPath, toNumber, toStringValue } from "./path.js";

const CATALOG_KEY = "catalog";

export interface CatalogCache {
  readonly fetchedAt: number;
  readonly data: CatalogData;
}

function readStringList(value: unknown): ReadonlyArray<string> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => (typeof item === "string" ? [item] : []));
}

function isReasoningOption(value: unknown): value is ReasoningOption {
  return typeof value === "string" && REASONING_OPTIONS.some((option) => option === value);
}

function readReasoningOptions(value: unknown): ReadonlyArray<ReasoningOption> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => (isReasoningOption(item) ? [item] : []));
}

function readPricing(source: unknown): CatalogData["models"][number]["pricing"] | undefined {
  if (source === null || typeof source !== "object") return undefined;
  const input = toNumber(getPath(source, "inputPerM"));
  const output = toNumber(getPath(source, "outputPerM"));
  if (input === undefined && output === undefined) return undefined;
  const cacheRead = toNumber(getPath(source, "cacheReadPerM"));
  const cacheWrite = toNumber(getPath(source, "cacheWritePerM"));
  return {
    inputPerM: input ?? 0,
    outputPerM: output ?? 0,
    ...(cacheRead === undefined ? {} : { cacheReadPerM: cacheRead }),
    ...(cacheWrite === undefined ? {} : { cacheWritePerM: cacheWrite }),
  };
}

function readModel(row: unknown): CatalogData["models"][number] | undefined {
  if (row === null || typeof row !== "object") return undefined;
  const id = toStringValue(getPath(row, "id"));
  const name = toStringValue(getPath(row, "name"));
  const provider = toStringValue(getPath(row, "provider"));
  const pricing = readPricing(getPath(row, "pricing"));
  if (!id || !name || !provider || !pricing) return undefined;
  const rank = toNumber(getPath(row, "rank")) ?? 0;
  const free = getPath(row, "free") === true;
  const subscriberOnly = getPath(row, "subscriberOnly") === true;
  const included = getPath(row, "included") === true || free || subscriberOnly;
  const originalPricing = readPricing(getPath(row, "originalPricing"));
  const discountPct = toNumber(getPath(row, "discountPct"));
  const promoTeaser = toStringValue(getPath(row, "promoTeaser"));
  const contextLength = toNumber(getPath(row, "contextLength"));
  const maxOutputTokens = toNumber(getPath(row, "maxOutputTokens"));
  const marketInput = toNumber(getPath(row, "marketInputPerM"));
  const marketOutput = toNumber(getPath(row, "marketOutputPerM"));
  const sunsetAt = toNumber(getPath(row, "sunsetAt"));
  return {
    rank,
    id,
    name,
    provider,
    free,
    subscriberOnly,
    included,
    ...(contextLength === undefined ? {} : { contextLength }),
    ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
    inputModalities: readStringList(getPath(row, "inputModalities")),
    outputModalities: readStringList(getPath(row, "outputModalities")),
    reasoning: getPath(row, "reasoning") === true,
    reasoningOptions: readReasoningOptions(getPath(row, "reasoningOptions")),
    toolCall: getPath(row, "toolCall") === true,
    pricing,
    ...(originalPricing ? { originalPricing } : {}),
    ...(discountPct === undefined ? {} : { discountPct }),
    ...(promoTeaser === undefined ? {} : { promoTeaser }),
    ...(marketInput === undefined ? {} : { marketInputPerM: marketInput }),
    ...(marketOutput === undefined ? {} : { marketOutputPerM: marketOutput }),
    ...(sunsetAt === undefined ? {} : { sunsetAt }),
  };
}

/**
 * Parses a stored catalog cache entry. Lenient by design: rows that fail
 * validation are dropped, and a missing or malformed envelope yields
 * `undefined` so the caller falls through to a live fetch.
 */
export function parseCatalogCache(raw: unknown): CatalogCache | undefined {
  if (raw === null || typeof raw !== "object") return undefined;
  const fetchedAt = getPath(raw, "fetchedAt");
  const data = getPath(raw, "data");
  if (typeof fetchedAt !== "number" || !Number.isFinite(fetchedAt)) return undefined;
  if (data === null || typeof data !== "object") return undefined;
  const models = getPath(data, "models");
  if (!Array.isArray(models)) return undefined;
  const usdIdrRate = toNumber(getPath(data, "usdIdrRate")) ?? 0;
  const freeTierRaw = getPath(data, "freeTier");
  const rpm = toNumber(getPath(freeTierRaw, "rpm"));
  const daily = toNumber(getPath(freeTierRaw, "daily"));
  return {
    fetchedAt,
    data: {
      models: models.flatMap((row) => {
        const model = readModel(row);
        return model ? [model] : [];
      }),
      usdIdrRate: Math.max(usdIdrRate, 0),
      ...(rpm !== undefined && daily !== undefined ? { freeTier: { rpm, daily } } : {}),
    },
  };
}

export async function loadCatalogCache(storage: SettingsStore): Promise<CatalogCache | undefined> {
  return parseCatalogCache(await storage.get(CATALOG_KEY));
}

export async function saveCatalogCache(storage: SettingsStore, cache: CatalogCache): Promise<void> {
  // Storage takes plain JSON; the round trip normalizes readonly arrays, and the
  // cast marks the already-constructed cache as the JSON value it is.
  const json = JSON.parse(JSON.stringify(cache)) as Schema.Json;
  await storage.set(CATALOG_KEY, json);
}
