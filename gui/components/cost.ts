import type { CatalogModel, ModelPoint, UsageModel } from "./types";

const PER_MILLION = 1_000_000;

/** Estimate a local model's Rupiah value from Kenari catalog pricing. */
export function estimateModelRp(
  point: Pick<ModelPoint, "input" | "output" | "cache">,
  catalogModel: CatalogModel | undefined,
): number {
  if (!catalogModel) return 0;
  const pricing = catalogModel.pricing;
  return (
    (point.input / PER_MILLION) * pricing.inputPerM +
    (point.output / PER_MILLION) * pricing.outputPerM +
    (point.cache / PER_MILLION) * (pricing.cacheReadPerM ?? 0)
  );
}

/**
 * Cost for a local model row in Rupiah: Kenari's `catalogRp` always wins,
 * then a Kenari catalog-pricing estimate; `undefined` means use the local USD cost.
 */
export function modelCostRp(
  entry: ModelPoint,
  kenariModel: UsageModel | undefined,
  catalogModel: CatalogModel | undefined,
): number | undefined {
  if (kenariModel) return kenariModel.catalogRp;
  const estimate = estimateModelRp(entry, catalogModel);
  return estimate > 0 ? estimate : undefined;
}
