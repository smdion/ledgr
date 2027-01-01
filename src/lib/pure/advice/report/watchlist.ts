/** Advisor report risk watchlist: IRMAA surcharges, from the engine's structured fields (never
 *  `warnings[]` text). Consecutive years collapse into one range, which points to the year table
 *  instead of an amount. */
import { MEDICARE_SURCHARGE } from "@/lib/config/display-labels/plain-names";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types/index";
import { formatCurrency } from "@/lib/utils/format";

interface WatchlistItem {
  startYear: number;
  endYear: number;
  detail: string;
}

export interface WatchlistSection {
  items: WatchlistItem[];
  narrative: string;
}

interface SurchargeYear {
  year: number;
  /** Deflated: the exact figure a single-year (unranged) entry's sentence states. */
  amount: number;
}

const singleYearDetail = (flag: SurchargeYear): string =>
  `Medicare surcharge of ${formatCurrency(flag.amount)} due to income two years earlier.`;

const rangeDetail = (yearCount: number): string =>
  `Medicare surcharge in each of these ${yearCount} years. See the year-by-year table for exact amounts.`;

export function buildWatchlist(
  decumulationYears: EngineDecumulationYear[],
  deflate: (v: number, year: number) => number,
): WatchlistSection {
  const flags: SurchargeYear[] = decumulationYears
    .filter((y) => y.irmaaCost > 0)
    .map((y) => ({ year: y.year, amount: deflate(y.irmaaCost, y.year) }))
    .sort((a, b) => a.year - b.year);

  const items: WatchlistItem[] = [];
  let i = 0;
  while (i < flags.length) {
    let j = i;
    while (j + 1 < flags.length && flags[j + 1]!.year === flags[j]!.year + 1) {
      j++;
    }
    const run = flags.slice(i, j + 1);
    const first = run[0]!;
    items.push({
      startYear: first.year,
      endYear: run[run.length - 1]!.year,
      detail:
        run.length === 1 ? singleYearDetail(first) : rangeDetail(run.length),
    });
    i = j + 1;
  }

  // With the short form: this can be the first place the report names it.
  const count = flags.length;
  const narrative =
    count === 0
      ? "No Medicare surcharges (IRMAA) were found in your projection."
      : `Across your retirement, this projection has ${count} year${count !== 1 ? "s" : ""} with a ${MEDICARE_SURCHARGE}. See below for the specific years.`;

  return { items, narrative };
}
