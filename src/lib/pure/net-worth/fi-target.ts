/**
 * The one FI target (HH-26) every reader computes through: Net Worth's card
 * and history, and Relocation's two arms (HH-47).
 */
import { safeDivide, sumBy } from "../../utils/math";
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import type { RetirementBudgetIssue } from "@/lib/config/display-labels/retirement-projection";

/** The yearly spending an FI target covers: the Retirement Profile's "FI
 *  target spending" choice, with the figures Retirement budget mode reads. */
export type FiSpending =
  | {
      mode: Extract<FiSpendingMode, "todays_budget">;
      /** The Retirement budget is chosen, but no projection runs to read it. */
      noProjection?: true;
    }
  | RetirementBudgetSpending;

type RetirementBudgetSpending = {
  mode: Extract<FiSpendingMode, "retirement_budget">;
  /** The profile's Retirement budget, yearly, today's dollars. */
  retirementBudget: number;
  /** Each person's resolved yearly benefit, today's dollars, summed. */
  socialSecurity: number;
  /** Why the budget read isn't the one the profile chose, where it isn't. */
  budgetIssues?: readonly RetirementBudgetIssue[];
  /** The mark for a person whose Social Security isn't entered (socialSecurityMark). */
  socialSecurityMark?: string;
};

/** What a screen says of the spending a target covers: its mode and notes. */
export type FiSpendingBasis = {
  mode: FiSpendingMode;
  noProjection: boolean;
  budgetIssues: readonly RetirementBudgetIssue[];
  /** Null when everyone's Social Security is entered, or the target doesn't read it. */
  socialSecurityMark: string | null;
};

/** The default choice, which reads no Retirement Profile figure. */
export const TODAYS_BUDGET_SPENDING: FiSpending = { mode: "todays_budget" };

/** What a screen says of the spending: its mode and notes, never its amounts. */
export function fiSpendingBasisOf(spending: FiSpending): FiSpendingBasis {
  return spending.mode === "todays_budget"
    ? {
        mode: spending.mode,
        noProjection: spending.noProjection === true,
        budgetIssues: [],
        socialSecurityMark: null,
      }
    : {
        mode: spending.mode,
        noProjection: false,
        budgetIssues: spending.budgetIssues ?? [],
        socialSecurityMark: spending.socialSecurityMark ?? null,
      };
}

/** A person's yearly benefit, today's dollars (buildSocialSecurityEntries). */
type SocialSecurityBenefit = {
  annualAmount: number;
  fromSpouseFiling?: { annualAmount: number };
};

/** Retirement budget mode's figures. Each person's benefit counts in full,
 *  whatever its start age: the amount after a spouse files where it rises. */
export function retirementBudgetSpending(
  retirementBudget: number,
  benefits: readonly SocialSecurityBenefit[],
): RetirementBudgetSpending {
  const resolved = (b: SocialSecurityBenefit) =>
    b.fromSpouseFiling?.annualAmount ?? b.annualAmount;
  return {
    mode: "retirement_budget",
    retirementBudget,
    socialSecurity: sumBy(benefits, resolved),
  };
}

/**
 * Today's Budget mode: the active Budget's yearly expenses ÷ the FI rate.
 * Retirement budget mode: (Retirement budget − Social Security) ÷ the FI rate;
 * null (no target, not a $0 one) when Social Security covers that budget.
 */
export function computeFiTarget(
  todaysBudget: number,
  spending: FiSpending,
  rate: number,
): number | null {
  if (spending.mode === "todays_budget") return safeDivide(todaysBudget, rate);
  const need = spending.retirementBudget - spending.socialSecurity;
  if (need <= 0) return spending.socialSecurity > 0 ? null : 0;
  return safeDivide(need, rate);
}

/** The portfolio a target asks for: none when Social Security covers the
 *  spending (a null target), as Relocation counts a covered arm. */
export function fiTargetNeed(target: number | null): number {
  return target === null ? 0 : target;
}

/** Relocation's two FI targets from each arm's yearly spending, one formula on
 *  both, and what the move adds (a covered arm counts as 0). In Retirement budget
 *  mode the current arm reads the Retirement budget and the relocation arm its
 *  own yearly spending, as Today's Budget mode does. */
export function relocationFiTargets(
  spendingByArm: { current: number; relocation: number },
  spending: FiSpending,
  rate: number,
) {
  const relocationSpending: FiSpending =
    spending.mode === "todays_budget"
      ? spending
      : { ...spending, retirementBudget: spendingByArm.relocation };
  const current = computeFiTarget(spendingByArm.current, spending, rate);
  const relocation = computeFiTarget(
    spendingByArm.relocation,
    relocationSpending,
    rate,
  );
  const added = fiTargetNeed(relocation) - fiTargetNeed(current);
  return { current, relocation, added };
}

/** FI progress: investable assets (portfolio and cash, not home equity) over
 *  the target; none with no target. */
export function fiProgressAgainst(target: number | null, investable: number) {
  return target === null ? null : safeDivide(investable, target);
}
