/**
 * What turning a budget item into a fund does in each Budget Profile. The question
 * asked first and the conversion read the same answer. Each profile's budget keeps
 * its total: a line that goes is what the fund gets there, and a line that stays
 * leaves the fund at $0.
 */
import { roundToCents } from "@/lib/utils/math";
import { computeBudgetAnnualTotal } from "./annual-total";
import { resolveBudgetColumn, type BudgetColumns } from "./item-amount";
import type { RetirementBudget } from "./retirement-budget";

/** A budget item as the conversion reads it. */
export type ConvertedItem = {
  id: number;
  profileId: number;
  amounts: number[];
  contributionAccountId: number | null;
  mortgageLoanId: number | null;
  /** Its budget-app links, each one service and category as a key. */
  links: readonly string[];
};

/** One Budget Profile's part in the conversion. */
export type ProfileFunding = {
  profileId: number;
  profileName: string;
  /** What the fund gets a month here. */
  monthly: number;
  /** This profile's line for the item, if it has one, and whether it goes. */
  line: { id: number; removed: boolean } | null;
  /** What the Retirement budget loses a year: a fund isn't retirement spending. $0 when this
   *  profile isn't the Retirement budget, or its line stays. */
  retirementLoss: number;
};

/** What an item budgets a year in `column`, as its budget counts it. */
function yearlyAmount(
  item: ConvertedItem,
  profile: BudgetColumns,
  column: number,
): number {
  return computeBudgetAnnualTotal(
    [item],
    resolveBudgetColumn(profile, column),
    profile,
  );
}

/** Each Budget Profile's part in turning item `itemId` into a fund that carries `carriedLinks`.
 *  `lines` holds the item and the same line in the other profiles, one a profile at most.
 *  Another profile's line stays when it stands for something the fund can't: a contribution,
 *  a loan, or a budget-app category the fund isn't linked to. `retirement` is the Retirement
 *  budget (null: no Retirement Profile); a typed one reads no lines, so it loses none. */
export function planItemToFund(
  itemId: number,
  carriedLinks: readonly string[],
  lines: readonly ConvertedItem[],
  profiles: readonly (BudgetColumns & { id: number; name: string })[],
  activeColumn: number,
  retirement: Pick<
    RetirementBudget<{ id: number }>,
    "profile" | "column" | "annualExpenses"
  > | null,
): ProfileFunding[] {
  const retirementId =
    retirement?.annualExpenses === undefined
      ? retirement?.profile?.id
      : undefined;
  const goes = (line: ConvertedItem) =>
    line.id === itemId ||
    (line.contributionAccountId === null &&
      line.mortgageLoanId === null &&
      line.links.every((link) => carriedLinks.includes(link)));
  return profiles.map((profile) => {
    const line = lines.find((l) => l.profileId === profile.id);
    const removed = line !== undefined && goes(line);
    return {
      profileId: profile.id,
      profileName: profile.name,
      monthly: removed
        ? roundToCents(yearlyAmount(line, profile, activeColumn) / 12)
        : 0,
      line: line ? { id: line.id, removed } : null,
      retirementLoss:
        removed && profile.id === retirementId
          ? yearlyAmount(line, profile, retirement?.column ?? activeColumn)
          : 0,
    };
  });
}
