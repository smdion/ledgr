/**
 * The built-in glide paths as their publishers set them (reference-data/simulation-presets.json):
 * each one's line of stocks and TIPS by years to retirement or by age, read as a mix at each whole
 * age for a plan's retirement age.
 */
import type { BuiltInMix, PublishedPath } from "@/lib/config/published-mix";
import type { SystemGlidePathKey } from "@/lib/constants/glide-path";

/** A published mix at one age, each share by asset class name. */
export type NamedMixEntry = { age: number; shares: Record<string, number> };

/** The retirement age the published documents assume, for a household with no plan. */
export const ASSUMED_RETIREMENT_AGE = 65;

/** The last age a glide path row can hold. */
export const LAST_MIX_AGE = 120;

/** How far a share may sit off a straight line, or two shares apart, and still be the same. */
const SAME_SHARE = 1e-9;

export function builtInMixOf(
  mixes: readonly BuiltInMix[],
  key: string,
): BuiltInMix {
  const mix = mixes.find((m) => m.preset === key);
  if (!mix) throw new Error(`No published mix for ${key}`);
  return mix;
}

/** The path's own stocks and TIPS at an age: a straight line between points, flat past the ends. */
function pathAt(path: PublishedPath, retirementAge: number, age: number) {
  const at = path.clock === "age" ? age : retirementAge - age;
  const { points } = path;
  const next = points.findIndex((p) => p.at >= at);
  const high = points.at(next)!;
  const low = next > 0 ? points[next - 1]! : high;
  const part = high === low ? 0 : (at - low.at) / (high.at - low.at);
  return {
    stocks: low.stocks + (high.stocks - low.stocks) * part,
    tips: low.tips + (high.tips - low.tips) * part,
  };
}

/** A built-in's share of stocks at an age for a plan retiring at `retirementAge`, and whether that
 *  is its limit's share because its own rule holds more. */
function stocksAt(
  mixes: readonly BuiltInMix[],
  key: string,
  retirementAge: number,
  age: number,
): { stocks: number; limited: boolean } {
  const { path } = builtInMixOf(mixes, key);
  const own = pathAt(path, retirementAge, age).stocks;
  if (path.atMost === undefined) return { stocks: own, limited: false };
  const most = stocksAt(mixes, path.atMost, retirementAge, age).stocks;
  return own > most + SAME_SHARE
    ? { stocks: most, limited: true }
    : { stocks: own, limited: false };
}

/** A built-in's share of stocks at an age, for a plan retiring at `retirementAge`. */
export const publishedStockShare = (
  mixes: readonly BuiltInMix[],
  key: SystemGlidePathKey,
  retirementAge: number,
  age: number,
): number => stocksAt(mixes, key, retirementAge, age).stocks;

/** The first and last age from `fromAge` on at which the mix holds its limit's stocks instead of
 *  its own rule's; null when it never does. */
export function limitedAges(
  mixes: readonly BuiltInMix[],
  key: SystemGlidePathKey,
  retirementAge: number,
  fromAge: number,
): { from: number; to: number } | null {
  const ages: number[] = [];
  for (let age = Math.max(0, fromAge); age <= LAST_MIX_AGE; age++)
    if (stocksAt(mixes, key, retirementAge, age).limited) ages.push(age);
  return ages.length === 0 ? null : { from: ages[0]!, to: ages.at(-1)! };
}

/** Whether a row a year before and one a year after give `row` by a straight line, class by class.
 *  Past either end the mix holds, so there the one neighbour stands on both sides. */
function onLine(
  row: NamedMixEntry,
  before: NamedMixEntry | undefined,
  after: NamedMixEntry | undefined,
) {
  const low = (before ?? after)!.shares;
  const high = (after ?? before)!.shares;
  return Object.entries(row.shares).every(
    ([name, share]) =>
      Math.abs((low[name]! + high[name]!) / 2 - share) <= SAME_SHARE,
  );
}

/** The tens from 20 to 90 always have a row, so a table of the mix reads by decade. */
const isTableAge = (age: number) => age % 10 === 0 && age >= 20 && age <= 90;

/** A built-in's published mix for a plan retiring at `retirementAge`: a row at each whole age from
 *  0 to 120 where a share's line bends, and at each ten in between. */
export function publishedMix(
  mixes: readonly BuiltInMix[],
  key: SystemGlidePathKey,
  retirementAge: number,
): NamedMixEntry[] {
  const { path } = builtInMixOf(mixes, key);
  const split = (shares: Record<string, number>, total: number) =>
    Object.entries(shares).map(([name, part]) => [name, part * total] as const);
  const ages = Array.from({ length: LAST_MIX_AGE + 1 }, (_, age) => age);
  const rows = ages.map((age): NamedMixEntry => {
    const { stocks } = stocksAt(mixes, key, retirementAge, age);
    const { tips } = pathAt(path, retirementAge, age);
    return {
      age,
      shares: Object.fromEntries([
        ...split(path.stockSplit, stocks),
        ...split(path.bondSplit, 1 - stocks - tips),
        [path.tipsClass, tips],
      ]),
    };
  });
  return rows.filter(
    (row, i) => isTableAge(row.age) || !onLine(row, rows[i - 1], rows[i + 1]),
  );
}
