// Hybrid usage: Kenari's synced totals are the anchor and local sessions add a
// catalog-priced estimate between syncs. Pure module so the delta math can be
// tested without the poller or network.
import type {
  CatalogData,
  CatalogModel,
  UsageBlock,
  UsageModel,
  UsageRange,
} from "../types/snapshot.js";
import type { UsageSummary } from "./usage.js";

const PER_MILLION = 1_000_000;
const RANGES: ReadonlyArray<UsageRange> = ["today", "24h", "7d", "30d"];
const SLICE_KEYS: Record<UsageRange, keyof UsageSummary> = {
  today: "today",
  "24h": "last24h",
  "7d": "last7d",
  "30d": "last30d",
};

export interface UsageMeta {
  readonly syncedAt: number;
  readonly estimated: boolean;
}

export interface HybridUsage {
  readonly usage: Partial<Record<UsageRange, UsageBlock>>;
  readonly meta: Partial<Record<UsageRange, UsageMeta>>;
}

export interface MergeUsageInput {
  readonly kenari: Partial<Record<UsageRange, UsageBlock>>;
  readonly local: UsageSummary;
  readonly baseline?: UsageSummary;
  readonly catalog?: CatalogData;
  readonly syncedAt: number;
}

function bareId(value: string): string {
  const slash = value.lastIndexOf("/");
  return slash < 0 ? value : value.slice(slash + 1);
}

export function mergeUsage(input: MergeUsageInput): HybridUsage {
  if (input.syncedAt <= 0) {
    return { usage: { ...input.kenari }, meta: {} };
  }

  const catalogExact = new Map<string, CatalogModel>();
  const catalogBare = new Map<string, CatalogModel>();
  for (const model of input.catalog?.models ?? []) {
    if (!catalogExact.has(model.id)) catalogExact.set(model.id, model);
    const bare = bareId(model.id);
    if (!catalogBare.has(bare)) catalogBare.set(bare, model);
  }

  const usage: Partial<Record<UsageRange, UsageBlock>> = {};
  const meta: Partial<Record<UsageRange, UsageMeta>> = {};

  for (const range of RANGES) {
    const block = input.kenari[range];
    if (!block) continue;
    if (!input.baseline) {
      usage[range] = block;
      meta[range] = { syncedAt: input.syncedAt, estimated: false };
      continue;
    }

    const sliceKey = SLICE_KEYS[range];
    const currentSlice = input.local[sliceKey];
    const baselineSlice = input.baseline[sliceKey];

    const rows: UsageModel[] = block.byModel.map((row) => ({ ...row }));
    const rowIndexExact = new Map<string, number>();
    const rowIndexBare = new Map<string, number>();
    rows.forEach((row, index) => {
      if (!rowIndexExact.has(row.model)) rowIndexExact.set(row.model, index);
      const bare = bareId(row.model);
      if (!rowIndexBare.has(bare)) rowIndexBare.set(bare, index);
    });

    let addedInput = 0;
    let addedTokens = 0;
    let addedCached = 0;
    let addedCost = 0;

    for (const [key, entry] of Object.entries(currentSlice.byModel)) {
      const slash = key.indexOf("/");
      if (slash <= 0) continue;
      const provider = key.slice(0, slash);
      // Only kenari sessions belong to Kenari's usage; other providers would
      // inflate these totals through bare-id catalog matches.
      if (provider !== "kenari") continue;
      const before = baselineSlice.byModel[key];
      const inputDelta = Math.max(0, entry.input - (before?.input ?? 0));
      const outputDelta = Math.max(0, entry.output - (before?.output ?? 0));
      const cacheDelta = Math.max(0, entry.cache - (before?.cache ?? 0));
      const tokensDelta = Math.max(0, entry.tokens - (before?.tokens ?? 0));
      if (inputDelta === 0 && outputDelta === 0 && cacheDelta === 0 && tokensDelta === 0) {
        continue;
      }

      const id = key.slice(slash + 1);
      // Route steps and BYOK models have no client-known Kenari price; their
      // cost lands at the next sync while tokens still move live.
      const isCustomModel = id.startsWith("byok/") || id.startsWith("route/");
      const catalogModel = isCustomModel
        ? undefined
        : (catalogExact.get(id) ?? catalogBare.get(bareId(id)));
      let costDelta = 0;
      if (catalogModel) {
        const pricing = catalogModel.pricing;
        costDelta =
          (inputDelta / PER_MILLION) * pricing.inputPerM +
          (outputDelta / PER_MILLION) * pricing.outputPerM +
          (cacheDelta / PER_MILLION) * (pricing.cacheReadPerM ?? 0);
      }

      addedInput += inputDelta;
      addedTokens += tokensDelta;
      addedCached += cacheDelta;
      addedCost += costDelta;

      const index = rowIndexExact.get(id) ?? rowIndexBare.get(bareId(id));
      if (index !== undefined) {
        const row = rows[index];
        if (row) {
          rows[index] = {
            ...row,
            input: row.input + inputDelta,
            tokens: row.tokens + tokensDelta,
            cached: row.cached + cacheDelta,
            costRp: row.costRp + costDelta,
            catalogRp: row.catalogRp + costDelta,
          };
        }
      } else if (costDelta > 0) {
        const added: UsageModel = {
          model: id,
          requests: 0,
          input: inputDelta,
          tokens: tokensDelta,
          cached: cacheDelta,
          costRp: costDelta,
          catalogRp: costDelta,
        };
        const nextIndex = rows.push(added) - 1;
        rowIndexExact.set(id, nextIndex);
        rowIndexBare.set(bareId(id), nextIndex);
      }
    }

    usage[range] = {
      ...block,
      input: block.input + addedInput,
      tokens: block.tokens + addedTokens,
      cached: block.cached + addedCached,
      costRp: block.costRp + addedCost,
      catalogRp: block.catalogRp + addedCost,
      byModel: rows,
    };
    meta[range] = { syncedAt: input.syncedAt, estimated: addedCost > 0 };
  }

  return { usage, meta };
}
