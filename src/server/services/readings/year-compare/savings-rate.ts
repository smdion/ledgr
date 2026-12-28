/** The comparison's Savings Rate section: each year's money into investment accounts as a share of
 *  its gross pay, by the rate Net Worth's yearly comparison shows. */
import {
  SAVINGS_RATE_ROW,
  savingsRateSays,
} from "@/lib/config/display-labels/year-compare-rows";
import { contributionRate } from "@/lib/pure/net-worth/contribution-rate";
import {
  compareRate,
  type CompareSection,
} from "@/lib/pure/net-worth/year-compare";
import type { HistoricalRow } from "./net-worth";

/** Null where the year has no contribution total, or no known pay. */
const rateOf = (row: HistoricalRow | null) =>
  row === null || row.perfContributions === null
    ? null
    : contributionRate(row, row.perfContributions);

export function savingsRateSection({
  earlier,
  later,
}: Record<
  "earlier" | "later",
  HistoricalRow | null
>): CompareSection<"savingsRate"> {
  const soFar = [earlier, later].find((row) => row?.isCurrent);
  return {
    title: "Savings Rate",
    rows: [
      compareRate("savingsRate", SAVINGS_RATE_ROW, {
        earlier: rateOf(earlier),
        later: rateOf(later),
      }),
    ],
    notes: [],
    about: savingsRateSays(soFar?.year),
  };
}
