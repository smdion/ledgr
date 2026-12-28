/** A balance's year in the dollars a view shows: the Projection table's and Brokerage's. */
import type { Deflate } from "./dollars";

/** A year's close, last year's (null in the plan's first year), and the year's own flows, all
 *  before `deflate`. */
export type ColumnChangeInput = {
  deflate: Deflate;
  balance: number;
  year: number;
  prev: { balance: number; year: number } | null;
  splitContribution: number;
  splitGrowth: number;
  splitWithdrawal: number;
};

/** A balance column's year: its change, the money in, growth and money out
 *  that make it, and where it began, each by its own date. With no year
 *  before, the start is today's balance: the close less this year's flows. */
export function computeColumnChange({
  deflate,
  balance,
  year,
  prev,
  splitContribution,
  splitGrowth,
  splitWithdrawal,
}: ColumnChangeInput) {
  const boyBalance = prev
    ? deflate(prev.balance, prev.year, "end")
    : deflate(
        balance - splitContribution - splitGrowth + splitWithdrawal,
        year,
      );
  return {
    displayChange: deflate(balance, year, "end") - boyBalance,
    displayContribution: deflate(splitContribution, year),
    displayGrowth: deflate(splitGrowth, year),
    displayWithdrawal: deflate(splitWithdrawal, year),
    boyBalance,
  };
}
