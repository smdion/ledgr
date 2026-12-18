/**
 * The Retirement budget a Retirement Profile holds, resolved in one place: the
 * projection, the loan-line choices and the column shift all read it here.
 */
import { storedAmount, storedColumn } from "@/lib/utils/stored-integer";
import type { RetirementBudgetIssue } from "@/lib/config/display-labels/retirement-projection";
import { pickBudgetProfileOrActive } from "./picked-profile";

/** The Retirement budget columns a Retirement Profile row stores. */
type RetirementBudgetHolder = {
  name: string;
  retirementBudgetProfileId: number | null;
  retirementBudgetColumn: number | null;
  retirementBudgetAmount: string | null;
};

/** A Budget Profile and column, or a typed yearly amount. */
export type RetirementBudget<P> = {
  /** The picked Budget Profile, else the active one (no pick, or a pick naming no profile). */
  profile: P | undefined;
  /** A pick names a profile that is gone: today's Budget applies, its column too. */
  pickGone: boolean;
  /** The column; left out when unreadable or the pick is gone (the active column applies). */
  column?: number;
  /** The typed yearly amount; left out when none or unreadable (the budget's lines apply). */
  annualExpenses?: number;
  /** Why the budget read isn't the one the profile chose, where it isn't. */
  issues: RetirementBudgetIssue[];
};

/** The Retirement budget the viewed Retirement Profile holds. A stored column
 *  below 0, or an amount that isn't $0 or more, is left out, as an issue. A
 *  gone pick is one too, unless a typed amount spends no profile. */
export function resolveRetirementBudget<
  P extends { id: number; isActive: boolean },
>(
  holder: RetirementBudgetHolder | undefined,
  budgetProfiles: P[],
): RetirementBudget<P> {
  const pickedId = holder?.retirementBudgetProfileId ?? null;
  const pickGone =
    pickedId !== null && !budgetProfiles.some((p) => p.id === pickedId);
  const savedColumn = holder?.retirementBudgetColumn ?? null;
  const savedAmount = holder?.retirementBudgetAmount ?? null;
  const column = storedColumn(savedColumn, undefined);
  const annualExpenses = storedAmount(savedAmount, undefined);
  const issues: RetirementBudgetIssue[] = [];
  if (savedColumn !== null && column === undefined)
    issues.push("column_unreadable");
  if (savedAmount !== null && annualExpenses === undefined)
    issues.push("amount_unreadable");
  if (pickGone && annualExpenses === undefined) issues.push("profile_gone");
  return {
    profile: pickBudgetProfileOrActive(budgetProfiles, pickedId),
    pickGone,
    column: pickGone ? undefined : column,
    annualExpenses,
    issues,
  };
}
