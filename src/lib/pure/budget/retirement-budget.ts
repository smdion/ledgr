/**
 * The Retirement budget a Retirement Profile holds, resolved in one place: the
 * projection, the loan-line choices and the column shift all read it here.
 */
import { storedAmount, storedColumn } from "@/lib/utils/stored-integer";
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
  /** The column; left out when none or the pick is gone (the active column applies). */
  column?: number;
  /** The typed yearly amount; left out when none (the budget's lines apply). */
  annualExpenses?: number;
};

/** The Retirement budget the viewed Retirement Profile holds. A stored column or amount that
 *  can't be used is left out; the plan and the FI target stop on one first. */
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
  return {
    profile: pickBudgetProfileOrActive(budgetProfiles, pickedId),
    pickGone,
    column: pickGone ? undefined : column,
    annualExpenses,
  };
}
