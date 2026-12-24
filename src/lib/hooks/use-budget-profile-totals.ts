"use client";

import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { trpc } from "@/lib/trpc";

/**
 * Every budget profile with its totals and "Unspent" (`budget.computeProfileTotals`) at the active
 * budget column, sent so a new column asks again. Only the screens that show them read it; the
 * shell reads the light list (useBudgetProfilesList).
 */
export function useBudgetProfileTotals() {
  const [selectedColumn] = useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0);
  return trpc.budget.computeProfileTotals.useQuery({ selectedColumn });
}
