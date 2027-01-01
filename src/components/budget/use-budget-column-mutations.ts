"use client";

/**
 * The active budget column, and the column mutations (add, remove, rename, months).
 */

import { trpc } from "@/lib/trpc";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";

/** The active column and its setter. */
export function useActiveBudgetColumn() {
  const save = trpc.budget.setActiveColumn.useMutation();
  return useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0, {
    // A cleared setting reads as the first column, as `unset` 0 says.
    writeVia: (column) => save.mutateAsync({ column: column ?? 0 }),
  });
}

export function useBudgetColumnMutations() {
  const addColumn = trpc.budget.addColumn.useMutation();
  const removeColumn = trpc.budget.removeColumn.useMutation();
  const renameColumn = trpc.budget.renameColumn.useMutation();
  const updateColumnMonths = trpc.budget.updateColumnMonths.useMutation();

  return {
    addColumn,
    removeColumn,
    renameColumn,
    updateColumnMonths,
  };
}
