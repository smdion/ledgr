/**
 * The pure parts of editing a growth model: a mix as the wire carries it and as stored, the check
 * that a glide path holds exactly the active asset classes, and the rates shown before any person
 * has an age. `services/simulation/growth-model-edit.ts` uses them.
 */
import type { GrowthChoice } from "@/lib/constants/growth-choice";
import type { GrowthRatesView } from "./growth-model";
import type { GlidePathEntry } from "./random";

/** One age as the wire carries it (`storedRowSchema` in config/growth-model.schema.ts). */
export type WireMixRow = {
  age: number;
  allocations: { assetClassId: number; share: number }[];
};

/** A mix by age as the wire carries it: ages ascending, each with its classes in id order. */
export function wireMix(mix: readonly GlidePathEntry[]): WireMixRow[] {
  return [...mix]
    .sort((a, b) => a.age - b.age)
    .map((entry) => ({
      age: entry.age,
      allocations: Object.entries(entry.allocations)
        .map(([id, share]) => ({ assetClassId: Number(id), share }))
        .sort((a, b) => a.assetClassId - b.assetClassId),
    }));
}

/** The allocation and rate columns hold 6 decimals. */
const STORED_DECIMALS = 6;
const storedText = (value: number) => value.toFixed(STORED_DECIMALS);

/** Wire ages as the rows a glide path table stores; the caller adds the owner's key. */
export function storedMixRows(rows: readonly WireMixRow[]) {
  return rows.flatMap((r) =>
    r.allocations.map((a) => ({
      age: r.age,
      assetClassId: a.assetClassId,
      allocation: storedText(a.share),
    })),
  );
}

/** Why a glide path may not be saved, or null: every age must list exactly the active asset
 *  classes (none unknown or turned off, none left out). The 100% check is the input schema's. */
export function refusedMixClasses(
  rows: readonly WireMixRow[],
  activeIds: ReadonlySet<number>,
): string | null {
  for (const r of rows) {
    const ids = r.allocations.map((a) => a.assetClassId);
    if (ids.some((id) => !activeIds.has(id)))
      return `Age ${r.age} names an asset class that doesn't exist or is turned off`;
    if (ids.length !== activeIds.size)
      return `Age ${r.age} must list every active asset class`;
  }
  return null;
}

/** The growth rates when no person gives the plan an age: the table's rows as they are, no rate
 *  "now", and no rate from the mix (it needs the plan's ages). */
export function ratesWithoutAges(
  growth: GrowthChoice,
  table: readonly { age: number; rate: number }[],
): GrowthRatesView {
  return {
    source: growth,
    shape: growth === "table" ? "step" : "perAge",
    now: { table: null, mix: null },
    points:
      growth === "table"
        ? [...table]
            .sort((a, b) => a.age - b.age)
            .map((r) => ({ age: r.age, rate: storedText(r.rate) }))
        : [],
  };
}
