"use client";

/**
 * The active budget column, and the column mutations (add, remove, rename, months). Each refreshes
 * every query: the plan's spending, pay and net worth read the budget.
 */

import { trpc } from "@/lib/trpc";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";

/** The active column and its setter. */
export function useActiveBudgetColumn() {
  const utils = trpc.useUtils();
  const save = trpc.budget.setActiveColumn.useMutation({
    onSuccess: () => void utils.invalidate(),
  });
  return useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0, {
    // A cleared setting reads as the first column, as `unset` 0 says.
    writeVia: (column) => save.mutateAsync({ column: column ?? 0 }),
  });
}

export function useBudgetColumnMutations() {
  const utils = trpc.useUtils();
  const refresh = { onSuccess: () => void utils.invalidate() };

  const addColumn = trpc.budget.addColumn.useMutation(refresh);
  const removeColumn = trpc.budget.removeColumn.useMutation(refresh);
  const renameColumn = trpc.budget.renameColumn.useMutation(refresh);
  const updateColumnMonths =
    trpc.budget.updateColumnMonths.useMutation(refresh);

  return {
    addColumn,
    removeColumn,
    renameColumn,
    updateColumnMonths,
  };
}
