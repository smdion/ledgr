/**
 * The pure parts of editing a growth model: a mix as the wire carries it and as stored, the
 * classes a save must list, and the typed rates as stored and what they lack.
 * `services/simulation/growth-model-edit.ts` uses them.
 */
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

/** The allocation and the typed rate columns hold 6 decimals. */
const STORED_DECIMALS = 6;
const storedText = (value: number) => value.toFixed(STORED_DECIMALS);

/** Typed rates as the table stores them: by age, without a row that repeats the rate before it. */
export function storedTypedRates(
  rows: readonly { age: number; rate: string }[],
) {
  return [...rows]
    .sort((a, b) => a.age - b.age)
    .map((r) => ({ age: r.age, rateOfReturn: storedText(Number(r.rate)) }))
    .filter((r, i, all) => r.rateOfReturn !== all[i - 1]?.rateOfReturn);
}

/** Why a plan can't grow at the typed rates, or null: none is typed, or none is in effect at the
 *  primary person's age today (`currentAge` null: no plan yet, so any rate will do). */
export function typedRatesMissing(
  ages: readonly number[],
  currentAge: number | null,
): string | null {
  if (ages.length === 0)
    return "No growth rates are typed yet. Type your rates by age on the profile first.";
  const first = Math.min(...ages);
  if (currentAge === null || first <= currentAge) return null;
  return `Your growth rates start at age ${first}, and the primary person is ${currentAge}. Add a rate that starts at age ${currentAge} or younger.`;
}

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
