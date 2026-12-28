"use client";

/**
 * The active budget column, and the column mutations (add, remove, rename, months).
 * updateColumnMonths also invalidates computeProfileTotals for the sidebar's
 * weighted annual total.
 */

import { trpc } from "@/lib/trpc";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { useInvalidateBudget } from "./use-invalidate-budget";

/** The active column and its setter. The server reads the saved column for the projection and
 *  the savings figures, so a save refreshes them. */
export function useActiveBudgetColumn() {
  const { invalidateColumnReaders } = useInvalidateBudget();
  const save = trpc.budget.setActiveColumn.useMutation({
    onSuccess: invalidateColumnReaders,
  });
  return useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0, {
    // A cleared setting reads as the first column, as `unset` 0 says.
    writeVia: (column) => save.mutateAsync({ column: column ?? 0 }),
  });
}

export function useBudgetColumnMutations() {
  const {
    invalidateSummary,
    invalidateSummaryAndProfiles,
    invalidateColumnReaders,
  } = useInvalidateBudget();
  const utils = trpc.useUtils();

  const addColumn = trpc.budget.addColumn.useMutation({
    onSuccess: invalidateSummary,
  });
  // Removing a column also moves the stored column settings (read through
  // the settings list) and Retirement Profiles' columns.
  const removeColumn = trpc.budget.removeColumn.useMutation({
    onSuccess: () => {
      invalidateColumnReaders();
      utils.settings.appSettings.list.invalidate();
    },
  });
  const renameColumn = trpc.budget.renameColumn.useMutation({
    onSuccess: invalidateSummary,
  });
  const updateColumnMonths = trpc.budget.updateColumnMonths.useMutation({
    onSuccess: invalidateSummaryAndProfiles,
  });

  return {
    addColumn,
    removeColumn,
    renameColumn,
    updateColumnMonths,
  };
}
