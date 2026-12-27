/** The savings goals' projections: the monthly pool each year, each fund's months ahead, and what
 *  they say of it. The Savings page, the Dashboard's Savings Goals card and the chat read these. */

import { TARGET_MODE_VALUES, type TargetMode } from "@/lib/config/enum-values";
import type { GoalStatus } from "@/lib/config/display-labels/goal-status";
import {
  buildSettledOccurrencesSet,
  computeDerivedPoolByYear,
  monthStarts,
  projectGoalBalances,
  type PlannedTransaction,
  type PoolGrowthEarner,
  type ProjectGoalBalancesOptions,
  type SavingsProjectionResult,
} from "./savings-projection";
import type { EFundResult } from "./efund.types";
import { goalStatus, monthsToTarget } from "./goal-status";
import type { SavingsResult } from "./savings.types";

/** The paycheck summary's part the pool grows from. */
export type PoolPaychecks = {
  people: {
    paycheck: { netPay: number; periodsPerYear: number } | null;
    job: {
      extraPaycheckRouting?: Pick<PoolGrowthEarner, "yearlyGrowth"> | null;
    } | null;
    budgetPerMonth?: number;
  }[];
};

/** The Savings summary's part the projections read. */
type GoalsSummary = {
  savings: Pick<SavingsResult, "goals">;
  goals: {
    id: number;
    parentGoalId: number | null;
    targetMode: string;
    targetDate: string | null;
    isEmergencyFund: boolean;
    currentMonthBudgeted: number | null;
  }[];
  plannedTransactions: PlannedTransaction[];
  allocationOverrides: ProjectGoalBalancesOptions["allocationOverrides"];
  efund: Pick<EFundResult, "neededAfterRepay"> | null;
};

export type GoalProjection = Omit<SavingsProjectionResult, "monthDates"> & {
  name: string;
  goalId: number;
  current: number;
  target: number;
  targetMode: TargetMode;
  targetDate: string | null;
  /** What the emergency fund still needs after repay; null for any other goal, or $0 essentials. */
  efundNeeded: number | null;
  monthlyAllocation: number;
};

/**
 * The monthly savings pool by year, from each earner's stored raise rates on their current
 * net pay. Assumes flat budget expenses. Empty without pay and a budget.
 */
export function poolByYearOf(
  paycheckData: PoolPaychecks | undefined,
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
    paycheckData.people.flatMap(
      ({ paycheck, job, budgetPerMonth }): PoolGrowthEarner[] =>
        paycheck && job
          ? [
              {
                netPay: paycheck.netPay,
                periodsPerYear: paycheck.periodsPerYear,
                // Regular checks only, as maxMonthlyFunding counts them: extra
                // biweekly checks are routed separately, not budget income.
                budgetPerMonth,
                yearlyGrowth: job.extraPaycheckRouting?.yearlyGrowth,
              },
            ]
          : [],
    ),
    { ...years, maxMonthlyFunding, budgetMonthlyTotal },
  );
}

/** Every active goal's balances and allocations ahead, sub-goals included. */
function allGoalProjections(
  {
    savings,
    goals,
    plannedTransactions,
    allocationOverrides,
    efund,
  }: GoalsSummary,
  poolByYear: Map<number, number>,
  now: Date,
  projectionMonths: number,
): (GoalProjection & { isSubGoal: boolean })[] {
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const settledOccurrences = buildSettledOccurrencesSet(plannedTransactions);
  function allocationForYear(baseAmount: number, year: number): number {
    const projectedPool = poolByYear.get(year);
    if (projectedPool === undefined) return baseAmount;
    const refPool = poolByYear.get(now.getFullYear()) ?? projectedPool;
    if (refPool <= 0) return baseAmount;
    return baseAmount * (projectedPool / refPool);
  }

  return savings.goals.map((goal) => {
    const raw = goalById.get(goal.goalId);
    const { goalId, name, current, target } = goal;
    // The stored snapshot (goal.monthlyAllocation) is the source of truth even
    // for percentage goals; it changes only on "Recalculate".
    const { monthlyAllocation } = goal;
    const { balances, monthEvents, monthlyAllocations, hasOverride } =
      projectGoalBalances(
        {
          id: goalId,
          current,
          monthlyAllocation,
          currentMonthBudgeted: raw?.currentMonthBudgeted,
        },
        {
          now,
          projectionMonths,
          plannedTransactions,
          allocationOverrides,
          settledOccurrences,
          allocationForYear,
        },
      );

    return {
      name,
      goalId,
      current,
      target,
      targetMode:
        TARGET_MODE_VALUES.find((mode) => mode === raw?.targetMode) ?? "fixed",
      targetDate: raw?.targetDate ?? null,
      efundNeeded: raw?.isEmergencyFund
        ? (efund?.neededAfterRepay ?? null)
        : null,
      monthlyAllocation,
      monthlyAllocations,
      balances,
      monthEvents,
      hasOverride,
      isSubGoal: !!raw?.parentGoalId,
    };
  });
}

/** Each parent fund's balances and allocations ahead, the largest allocation first. */
export function goalProjectionsOf(
  summary: GoalsSummary,
  poolByYear: Map<number, number>,
  now: Date,
  projectionMonths: number,
): GoalProjection[] {
  return allGoalProjections(summary, poolByYear, now, projectionMonths)
    .filter((goal) => !goal.isSubGoal)
    .sort((a, b) => b.monthlyAllocation - a.monthlyAllocation);
}

/** How far ahead a goal's months to its target are looked for. */
export const GOAL_YEARS_AHEAD = 30;

/** What a goal's projection says of it. */
export type GoalStanding = {
  goalId: number;
  status: GoalStatus;
  monthsToTarget: number | null;
};

/** Every active goal's status over the Savings page's chosen years, and its months to target
 *  however far ahead (`GOAL_YEARS_AHEAD`, which `poolByYear` must cover). */
export function goalStandingsOf(
  summary: GoalsSummary,
  poolByYear: Map<number, number>,
  today: Date,
  chosenYears: number,
): GoalStanding[] {
  const months = chosenYears * 12;
  const monthDates = monthStarts(today, months);
  return allGoalProjections(
    summary,
    poolByYear,
    today,
    Math.max(months, GOAL_YEARS_AHEAD * 12),
  ).map((goal) => ({
    goalId: goal.goalId,
    status: goalStatus(
      {
        ...goal,
        balances: goal.balances.slice(0, months),
        monthEvents: goal.monthEvents.slice(0, months),
      },
      monthDates,
      today,
    ),
    monthsToTarget: monthsToTarget(goal),
  }));
}
