"use client";

import { trpc } from "@/lib/trpc";
import { useActiveContributionProfile } from "@/lib/hooks/use-active-contrib-profile";
import { useActiveSalaryProfile } from "@/lib/hooks/use-active-salary-profile";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import {
  computeMaxMonthlyFunding,
  deriveBudgetMonthlyTotal,
  type CapacityPerson,
} from "@/lib/pure/savings/savings-capacity";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";

/**
 * The pay and the budget the savings pool comes from. They use the active profiles, as the
 * Budget page does, so budget item amounts, the pool and the payroll breakdown never disagree.
 */
export function usePoolInputs() {
  const [budgetColumn] = useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0);
  const [activeContributionProfileId] = useActiveContributionProfile();
  const [activeSalaryProfileId] = useActiveSalaryProfile();
  // The active ids, sent explicitly (null while loading = none).
  const paySelection = {
    contribution: activeContributionProfileId,
    salary: activeSalaryProfileId,
  };
  const budget = trpc.budget.computeActiveSummary.useQuery({
    selectedColumn: budgetColumn,
    selection: paySelection,
  });
  const { data: budgetData } = budget;

  const paycheckInput = {
    ...(activeContributionProfileId != null
      ? { contributionProfileId: activeContributionProfileId }
      : {}),
    ...(activeSalaryProfileId != null
      ? { salaryProfileId: activeSalaryProfileId }
      : {}),
  };
  const paycheck = trpc.paycheck.computeSummary.useQuery(
    Object.keys(paycheckInput).length > 0 ? paycheckInput : undefined,
  );
  const { data: paycheckData } = paycheck;

  // ── Budget leftover ──
  const budgetMonthlyTotal = deriveBudgetMonthlyTotal(budgetData);
  const maxMonthlyFunding =
    paycheckData && budgetMonthlyTotal !== null
      ? computeMaxMonthlyFunding(
          paycheckData.people as CapacityPerson[],
          budgetMonthlyTotal,
        )
      : null;

  return {
    paycheck,
    budget,
    activeContributionProfileId,
    budgetLabel: budgetData?.columnLabels?.[budgetColumn], // columnLabels is stored jsonb, typed by $type only: kept guarded.
    paycheckData,
    budgetMonthlyTotal,
    maxMonthlyFunding,
    // The profiles this preview used, threaded into the recalculate and
    // lock-in mutations so their live pool matches it.
    recalcIncomeParams: { ...paycheckInput, selection: paySelection },
  };
}
