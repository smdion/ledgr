/** The comparison's Savings Rate section: each year's money into investment accounts as a share of
 *  its gross pay, by the rate Net Worth's yearly comparison shows. */
import {
  SAVINGS_RATE_ROW,
  savingsRateSays,
} from "@/lib/config/display-labels/year-compare-rows";
import {
  type AccountSoFar,
  contributionRates,
} from "@/lib/pure/net-worth/contribution-rate";
import {
  compareRate,
  type CompareSection,
} from "@/lib/pure/net-worth/year-compare";
import type { HistoricalRow } from "./net-worth";

/** Null where the year has no money recorded or planned, or no known pay. */
function rateOf(row: HistoricalRow | null, soFar: readonly AccountSoFar[]) {
  if (row === null) return null;
  const { rate } = contributionRates(row, soFar).portfolio;
  return row.perfContributions === null && rate === 0 ? null : rate;
}

export function savingsRateSection(
  { earlier, later }: Record<"earlier" | "later", HistoricalRow | null>,
  /** This year's money in so far, by account (loadAccountsSoFar). */
  accounts: readonly AccountSoFar[],
): CompareSection<"savingsRate"> {
  const soFar = [earlier, later].find((row) => row?.isCurrent);
  return {
    title: "Savings Rate",
    rows: [
      compareRate("savingsRate", SAVINGS_RATE_ROW, {
        earlier: rateOf(earlier, accounts),
        later: rateOf(later, accounts),
      }),
    ],
    notes: [],
    about: savingsRateSays(soFar?.year),
  };
}
