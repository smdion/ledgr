"use client";

import { trpc } from "@/lib/trpc";
import { useActiveRetirementProfile } from "@/lib/hooks/use-active-retirement-profile";
import { resolveRetirementBudget } from "@/lib/pure/budget/retirement-budget";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import { useCurrentArmColumn } from "./use-current-arm-column";

type BudgetProfile = {
  id: number;
  isActive: boolean;
  columnLabels: readonly string[];
};

/** The relocation arm's column: the one picked; else, in Retirement budget mode, the Retirement
 *  budget's column number (the active one where it saves none), read on the arm's own Budget
 *  Profile (at least 0, as a comparison stores it); else column 1. Null while either loads. */
export function useRelocationArmColumn(
  profile: BudgetProfile | undefined,
  budgetProfiles: BudgetProfile[],
  picked: number | null,
): number | null {
  const [activeId] = useActiveRetirementProfile();
  const { data: profiles } = trpc.retirement.retirementProfiles.list.useQuery();
  const activeColumn = useCurrentArmColumn(profile, null);
  if (picked !== null) return picked;
  if (!profiles || activeColumn === null) return null;
  const active = profiles.find((p) => p.id === activeId);
  if (active?.fiSpending !== "retirement_budget") return 1;
  const { column } = resolveRetirementBudget(active, budgetProfiles);
  return column === undefined
    ? activeColumn
    : Math.max(0, clampBudgetColumn(profile, column));
}
