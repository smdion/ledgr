/**
 * Where the plan expected the money to be today: the last finalized year's ending balance grown
 * at the plan's return for the year so far, plus that part's planned contributions, which come in
 * evenly while someone works. A projection, from today's balances, can't.
 */
import { MS_PER_DAY } from "@/lib/constants";

/** Share of `year` gone by at the end of `day` (YYYY-MM-DD). */
export function yearFraction(day: string, year: number): number {
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  const at = Date.parse(`${day}T00:00:00Z`) + MS_PER_DAY;
  return Math.min(1, Math.max(0, (at - start) / (end - start)));
}

export function planExpectedNow(args: {
  yearStartBalance: number;
  /** The plan's annual return this year. */
  annualRate: number;
  /** The plan's contributions over a whole year, employer included, and the share of the year
   *  they run (`planYearSaving`). */
  saving: { yearly: number; until: number };
  /** Share of the year gone by. */
  fraction: number;
}): number {
  const { yearStartBalance, annualRate, saving, fraction } = args;
  const growth = (share: number) => Math.pow(1 + annualRate, share);
  // The money in so far came in halfway through its share of the year, on average.
  const paid = Math.min(fraction, saving.until);
  return (
    yearStartBalance * growth(fraction) +
    saving.yearly * paid * growth(fraction - paid / 2)
  );
}
