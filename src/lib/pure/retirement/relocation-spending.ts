/** A relocation scenario's spending a year at a time, for the FI projection. */
import type {
  BudgetYearOverride,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import {
  growingBudget,
  isWorkingYear,
  loanPaymentsDue,
} from "@/lib/pure/engine";
import { computeBudgetAnnualTotal } from "@/lib/pure/budget/annual-total";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import { flatDeflator } from "@/lib/pure/simulation/dollars";
import type { RelocationReason } from "@/lib/config/relocation-reasons";
import {
  purchaseMonthlyForYear,
  type precomputePurchases,
} from "@/lib/pure/retirement/relocation";
import { purchasesOfMove } from "@/lib/pure/retirement/relocation-move-purchases";
import type { RelocationYearAdjustment } from "@/lib/pure/retirement/relocation.types";
import { yearAdjustmentGap } from "@/lib/pure/retirement/year-adjustment-gap";
import { yearAdjustmentBudget } from "@/lib/pure/retirement/year-adjustment-budget";

/** A Budget Profile's monthly total per column, its linked lines resolved under one scenario's profiles. */
export type ProfileColumnTotals = {
  id: number;
  columnLabels: readonly string[];
  columnMonths: number[] | null;
  columnTotals: number[];
};

/**
 * A profile's monthly spending in a column: a weighted profile weighs every column by its months,
 * else the column clamped to the profile's. With one total per column label, the totals sum as one
 * line holding them, so this is the projection's own budget total (`computeBudgetAnnualTotal`).
 */
function profileColumnMonthly(
  profile: ProfileColumnTotals,
  column: number,
): number {
  return (
    computeBudgetAnnualTotal(
      [{ amounts: profile.columnTotals }],
      clampBudgetColumn(profile, column),
      profile,
    ) / 12
  );
}

/** A year adjustment's monthly spending, in today's dollars. */
export type ResolvedYearAdjustment = { year: number; monthlyExpenses: number };

/**
 * Each year adjustment's monthly spending. One typed in keeps its amount; one naming a Budget
 * Profile and column spends that column from `totals`. One naming a profile absent from `totals`,
 * or no column, or typed below $0, is left out: its year spends the budget, and a reason names it.
 */
export function resolveYearAdjustments<A extends RelocationYearAdjustment>(
  adjustments: readonly A[],
  totals: readonly ProfileColumnTotals[],
): {
  adjustments: (A & ResolvedYearAdjustment)[];
  reasons: RelocationReason[];
} {
  const resolved: (A & ResolvedYearAdjustment)[] = [];
  const reasons: RelocationReason[] = [];
  for (const adjustment of adjustments) {
    const gap = yearAdjustmentGap(adjustment, totals);
    const budget = yearAdjustmentBudget(adjustment);
    const profile = budget && totals.find((p) => p.id === budget.profileId);
    if (gap)
      reasons.push({ kind: "year-adjustment-gap", year: adjustment.year, gap });
    // With no gap, an adjustment with no profile is a typed amount.
    else if (!profile || budget.column == null) resolved.push(adjustment);
    else
      resolved.push({
        ...adjustment,
        monthlyExpenses: profileColumnMonthly(profile, budget.column),
      });
  }
  return { adjustments: resolved, reasons };
}

/**
 * A move year's monthly spending as budget overrides, for every working year from it on, with the
 * large purchases that move makes. Year N carries N years of inflation from the engine's year 0
 * (the snapshot's year, which can trail the calendar), as its un-overridden expenses do.
 */
export function relocationExpenseSchedule(
  base: Pick<
    ProjectionInput,
    "asOfDate" | "expenseEndings" | "withdrawalsStartYear"
  >,
  spending: { annual: number; inflationRate: number },
  adjustments: readonly ResolvedYearAdjustment[],
  purchases: ReturnType<typeof precomputePurchases>,
) {
  const yearZero = base.asOfDate.getFullYear();
  const prices = flatDeflator(yearZero, spending.inflationRate);
  const adjustmentByYear = new Map(adjustments.map((a) => [a.year, a]));
  const inflation = (y: number) => prices.indexOf(y);
  const growing = growingBudget(
    spending.annual,
    base.expenseEndings,
    "accumulation",
  );
  // A year's spending, monthly: its adjustment, inflated from today, else the budget as the
  // engine spends it (its loan payments flat, the rest inflated); plus its large purchases.
  const monthlyFor = (y: number, made: typeof purchases) => {
    const adjustment = adjustmentByYear.get(y);
    const spent = adjustment
      ? adjustment.monthlyExpenses * inflation(y)
      : (growing / 12) * inflation(y) +
        loanPaymentsDue(base.expenseEndings, "accumulation", y) / 12;
    return spent + purchaseMonthlyForYear(y, made, inflation(y));
  };
  // Stops at the first retirement year: a budget override there replaces the seeded
  // retirement budget (and later years inflate from it).
  // Each row is already inflated to its year, so the engine spends it as typed.
  return (from: number) => {
    const made = purchasesOfMove(purchases, from, yearZero);
    const schedule: BudgetYearOverride[] = [];
    for (let y = from; isWorkingYear(base, y); y++)
      schedule.push({ year: y, value: monthlyFor(y, made), nominal: true });
    return schedule;
  };
}
