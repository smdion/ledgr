/** The budget's money by what each line counts as, and how a share compares with Ramsey's range. */
import { COUNTS_AS_VALUES, type CountsAs } from "@/lib/config/enum-values";
import type { CountsAsRange } from "@/lib/config/counts-as";
import { sumBy } from "@/lib/utils/math";
import { computeBudgetAnnualTotal } from "./annual-total";
import type { BudgetInput } from "./budget.types";
import type { BudgetColumns } from "./item-amount";

type BudgetLine = Pick<BudgetInput["items"][number], "category" | "amounts"> & {
  id: number;
  subcategory: string;
  countsAs: CountsAs | null;
  contributionAccountId: number | null;
};

export type CountedLine = {
  id: number;
  categoryName: string;
  name: string;
  annual: number;
};
/** One "Counts as" with its lines; null holds the lines nobody has sorted. */
export type CountedMoney = {
  countsAs: CountsAs | null;
  annual: number;
  lines: CountedLine[];
};

/**
 * Each "Counts as" that has lines, in the config's order, then the lines not sorted yet. A line
 * linked to a contribution is left out: its money is the contribution's, counted there.
 */
export function budgetByCountsAs(
  budgetLines: readonly BudgetLine[],
  column: number,
  profile: BudgetColumns,
): CountedMoney[] {
  const own = budgetLines.filter((l) => l.contributionAccountId === null);
  return [...COUNTS_AS_VALUES, null].flatMap((countsAs) => {
    const lines = own
      .filter((l) => l.countsAs === countsAs)
      .map((l) => ({
        id: l.id,
        categoryName: l.category,
        name: l.subcategory,
        annual: computeBudgetAnnualTotal([l], column, profile),
      }));
    return lines.length > 0
      ? [{ countsAs, annual: sumBy(lines, (l) => l.annual), lines }]
      : [];
  });
}

export type RangeStanding = {
  place: "below" | "onTarget" | "above";
  isMet: boolean;
};

/** Where a share of take-home pay stands: a goal is met from the range's low end up, a limit at or
 *  under its high end. */
export function rangeStanding(
  share: number,
  { low, high, isGoal }: CountsAsRange,
): RangeStanding {
  if (share < low) return { place: "below", isMet: !isGoal };
  if (share > high && !isGoal) return { place: "above", isMet: false };
  return { place: "onTarget", isMet: true };
}
