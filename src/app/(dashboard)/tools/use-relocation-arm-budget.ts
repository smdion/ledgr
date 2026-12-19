"use client";

import { useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { useActiveRetirementProfile } from "@/lib/hooks/use-active-retirement-profile";
import { resolveRetirementBudget } from "@/lib/pure/budget/retirement-budget";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import { roundToCents } from "@/lib/utils/math";
import { useCurrentArmColumn } from "./use-current-arm-column";

type BudgetProfile = {
  id: number;
  isActive: boolean;
  columnLabels: readonly string[];
};

/** The relocation arm's column: the one picked; else the Retirement budget's column number (the
 *  active one where it saves none), read on the arm's own Budget Profile (at least 0, as a
 *  comparison stores it); else column 1 in Today's Budget mode (`budget` undefined). */
function armColumn(
  profile: BudgetProfile | undefined,
  budget: { column?: number } | undefined,
  activeColumn: number | null,
  picked: number | null,
): number | null {
  if (picked !== null || activeColumn === null) return picked;
  if (!budget) return 1;
  return budget.column === undefined
    ? activeColumn
    : Math.max(0, clampBudgetColumn(profile, budget.column));
}

/**
 * The relocation arm's budget: the picks (null: not picked), else in Retirement budget mode the
 * Retirement budget, its typed yearly amount only while nothing is picked. `input` is what the
 * queries and a save send, null while it loads; `customAmount` is the monthly field's text.
 */
export function useRelocationArmBudget(
  budgetProfiles: BudgetProfile[],
  defaultProfileId: number | undefined,
  pickedProfileId: number | null,
  pickedColumn: number | null,
  pickedAmount: string | null,
) {
  const [activeId] = useActiveRetirementProfile();
  const { data: profiles } = trpc.retirement.retirementProfiles.list.useQuery();
  const active = profiles?.find((p) => p.id === activeId);
  const budget =
    active?.fiSpending === "retirement_budget"
      ? resolveRetirementBudget(active, budgetProfiles)
      : undefined;
  const profileId = pickedProfileId ?? budget?.profile?.id ?? defaultProfileId;
  const profile = budgetProfiles.find((p) => p.id === profileId);
  const activeColumn = useCurrentArmColumn(profile, null);
  const column = armColumn(
    profile,
    budget,
    profiles ? activeColumn : null,
    pickedColumn,
  );
  const picked =
    pickedProfileId !== null || pickedColumn !== null || pickedAmount !== null;
  const yearly = picked ? null : (budget?.annualExpenses ?? null);
  const customAmount =
    yearly === null ? (pickedAmount ?? "") : String(roundToCents(yearly / 12));

  const input = useMemo(
    () =>
      profileId === undefined || column === null
        ? null
        : {
            relocationProfileId: profileId,
            relocationBudgetColumn: column,
            relocationExpenseOverride: customAmount
              ? parseFloat(customAmount)
              : null,
            relocationYearlyExpense: yearly,
          },
    [profileId, column, customAmount, yearly],
  );
  return { input, customAmount };
}
