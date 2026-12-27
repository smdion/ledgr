/** What January 1 changes: the IRS limits of this year against the next, and the starting balances
 *  a closed year sets. */
import { YEAR_COMPARE_AHEAD_ROWS as ROWS } from "@/lib/config/display-labels/year-compare-ahead";
import {
  ACCOUNT_LIMIT_KEYS,
  requireTaxLimitKey,
} from "@/lib/config/tax-limit-keys";
import { compareMoney, type CompareRow } from "./year-compare";

/** A row per account limit either year stores; one a year doesn't store is not recorded. */
export function limitRows(
  thisYear: Record<string, number>,
  nextYear: Record<string, number>,
): CompareRow[] {
  return [...ACCOUNT_LIMIT_KEYS].flatMap((key) => {
    const earlier = thisYear[key] ?? null;
    const later = nextYear[key] ?? null;
    if (earlier === null && later === null) return [];
    const { group, label } = requireTaxLimitKey(key);
    return [compareMoney(key, `${group}: ${label}`, { earlier, later })];
  });
}

type HouseholdYear = {
  year: number;
  isFinalized: boolean;
  beginningBalance: number;
};

/** All accounts' balance at the start of `year` and the next, once `year`'s close has set the
 *  next; until then, the year whose close sets the next starting balances (null: none is open). */
export function startingBalances(
  household: readonly HouseholdYear[],
  year: number,
): { rows: CompareRow[]; toClose: number | null } {
  const of = (y: number) => household.find((h) => h.year === y);
  if (of(year - 1)?.isFinalized === false)
    return { rows: [], toClose: year - 1 };
  const [now, next] = [of(year), of(year + 1)];
  if (now?.isFinalized === false) return { rows: [], toClose: year };
  if (!now || !next) return { rows: [], toClose: null };
  return {
    rows: [
      compareMoney("startOfYear", ROWS.startOfYear, {
        earlier: now.beginningBalance,
        later: next.beginningBalance,
      }),
    ],
    toClose: null,
  };
}
