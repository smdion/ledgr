/** The savings goals' projections: the monthly pool each year, and each fund's months ahead. */

import type { RouterOutputs } from "@/lib/trpc";
import type { ExtraPaycheckRoutingData } from "@/lib/db/schema-pg";
import type { GoalProjection } from "@/components/savings/types";
import { TARGET_MODE_VALUES, type TargetMode } from "@/lib/config/enum-values";
import {
  buildSettledOccurrencesSet,
  computeDerivedPoolByYear,
  projectGoalBalances,
  type PoolGrowthEarner,
} from "@/lib/pure/savings/savings-projection";

function isTargetMode(v: unknown): v is TargetMode {
  return TARGET_MODE_VALUES.includes(v as TargetMode);
}

/**
 * The monthly savings pool by year, from each earner's stored raise rates on their current
 * net pay. Assumes flat budget expenses. Empty without pay and a budget.
 */
export function poolByYearOf(
  paycheckData: RouterOutputs["paycheck"]["computeSummary"] | undefined,
  maxMonthlyFunding: number | null,
  budgetMonthlyTotal: number | null,
  years: { startYear: number; projectionYears: number },
): Map<number, number> {
  if (
    maxMonthlyFunding === null ||
    budgetMonthlyTotal === null ||
    !paycheckData
  )
    return new Map();
  return computeDerivedPoolByYear(
    paycheckData.people
      .filter((p) => p.paycheck && p.job)
      .map((p): PoolGrowthEarner => {
        const pc = p.paycheck as { netPay: number; periodsPerYear: number };
        const routing = (
          p.job as { extraPaycheckRouting?: ExtraPaycheckRoutingData | null }
        ).extraPaycheckRouting;
        return {
          netPay: pc.netPay,
          periodsPerYear: pc.periodsPerYear,
          // Use budgetPerMonth (regular checks only) to match how
          // maxMonthlyFunding is computed — extra biweekly checks are
          // routed separately, not budget income.
          budgetPerMonth: (p as { budgetPerMonth?: number }).budgetPerMonth,
          yearlyGrowth: routing?.yearlyGrowth,
        };
      }),
    { ...years, maxMonthlyFunding, budgetMonthlyTotal },
  );
}

/** Each parent fund's balances and allocations ahead, the largest allocation first. */
export function goalProjectionsOf(
  {
    savings,
    goals,
    plannedTransactions,
    allocationOverrides,
    efund,
  }: RouterOutputs["savings"]["computeSummary"],
  poolByYear: Map<number, number>,
  now: Date,
  projectionMonths: number,
): GoalProjection[] {
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const settledOccurrences = buildSettledOccurrencesSet(plannedTransactions);
  function getAllocationForYear(baseAmount: number, year: number): number {
    const projectedPool = poolByYear.get(year);
    if (projectedPool === undefined) return baseAmount;
    const refPool = poolByYear.get(now.getFullYear()) ?? projectedPool;
    if (refPool <= 0) return baseAmount;
    return baseAmount * (projectedPool / refPool);
  }

  return savings.goals
    .filter((goal) => !goalById.get(goal.goalId)?.parentGoalId)
    .map((goal) => {
      const raw = goalById.get(goal.goalId);
      const goalId = goal.goalId;
      // The stored snapshot (goal.monthlyAllocation) is the source of truth even
      // for percentage goals; it changes only on "Recalculate".
      const baseAllocation = goal.monthlyAllocation;
      const { balances, monthEvents, monthlyAllocations, hasOverride } =
        projectGoalBalances(
          {
            id: goalId,
            current: goal.current,
            monthlyAllocation: baseAllocation,
            currentMonthBudgeted: raw?.currentMonthBudgeted,
          },
          {
            now,
            projectionMonths,
            plannedTransactions,
            allocationOverrides,
            settledOccurrences,
            allocationForYear: getAllocationForYear,
          },
        );

      return {
        name: goal.name,
        goalId,
        current: goal.current,
        target: goal.target,
        targetMode: isTargetMode(raw?.targetMode) ? raw.targetMode : "fixed",
        targetDate: raw?.targetDate ?? null,
        efundNeeded: raw?.isEmergencyFund
          ? (efund?.neededAfterRepay ?? null)
          : null,
        monthlyAllocation: baseAllocation,
        monthlyAllocations,
        balances,
        monthEvents,
        hasOverride,
      };
    })
    .sort((a, b) => b.monthlyAllocation - a.monthlyAllocation);
}
