import type { Schema } from "effect";
import type { UsagePoint, UsageRange } from "../types/snapshot.js";
import type { SettingsStore } from "./config.js";
import { getPath, toNumber, toStringValue } from "./path.js";

const SERIES_KEY = "series";

export type SeriesData = Partial<Record<UsageRange, ReadonlyArray<UsagePoint>>>;

export interface SeriesCache {
  readonly fetchedAt: number;
  readonly data: SeriesData;
}

const RANGES: ReadonlyArray<UsageRange> = ["today", "24h", "7d", "30d"];

function readPoint(row: unknown): UsagePoint | undefined {
  if (row === null || typeof row !== "object") return undefined;
  const label = toStringValue(getPath(row, "label"));
  const requests = toNumber(getPath(row, "requests"));
  const costRp = toNumber(getPath(row, "costRp"));
  if (label === undefined || requests === undefined || costRp === undefined) return undefined;
  const at = toNumber(getPath(row, "at"));
  const catalogRp = toNumber(getPath(row, "catalogRp"));
  return {
    label,
    ...(at === undefined ? {} : { at }),
    requests,
    costRp,
    ...(catalogRp === undefined ? {} : { catalogRp }),
  };
}

function readPoints(value: unknown): ReadonlyArray<UsagePoint> | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((row) => {
    const point = readPoint(row);
    return point ? [point] : [];
  });
}

/**
 * Parses a stored chart-series cache entry. Lenient by design: points that
 * fail validation are dropped, and a missing or malformed envelope yields
 * `undefined` so the caller falls through to a live fetch.
 */
export function parseSeriesCache(raw: unknown): SeriesCache | undefined {
  if (raw === null || typeof raw !== "object") return undefined;
  const fetchedAt = getPath(raw, "fetchedAt");
  const data = getPath(raw, "data");
  if (typeof fetchedAt !== "number" || !Number.isFinite(fetchedAt)) return undefined;
  if (data === null || typeof data !== "object") return undefined;
  const series: Partial<Record<UsageRange, ReadonlyArray<UsagePoint>>> = {};
  for (const range of RANGES) {
    const points = readPoints(getPath(data, range));
    if (points !== undefined) series[range] = points;
  }
  return { fetchedAt, data: series };
}

export async function loadSeriesCache(storage: SettingsStore): Promise<SeriesCache | undefined> {
  return parseSeriesCache(await storage.get(SERIES_KEY));
}

export async function saveSeriesCache(storage: SettingsStore, cache: SeriesCache): Promise<void> {
  // Storage takes plain JSON; the round trip normalizes readonly arrays, and the
  // cast marks the already-constructed cache as the JSON value it is.
  const json = JSON.parse(JSON.stringify(cache)) as Schema.Json;
  await storage.set(SERIES_KEY, json);
}
