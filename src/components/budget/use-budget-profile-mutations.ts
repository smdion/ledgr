"use client";

/**
 * Budget profile mutations. Each refreshes every query: most read the active budget without naming
 * it, the plan and net worth included.
 */

import { trpc } from "@/lib/trpc";

export function useBudgetProfileMutations() {
  const utils = trpc.useUtils();
  const refresh = { onSuccess: () => void utils.invalidate() };

  const setActiveProfile = trpc.budget.setActiveProfile.useMutation(refresh);
  const createProfile = trpc.budget.createProfile.useMutation(refresh);
  const deleteProfile = trpc.budget.deleteProfile.useMutation(refresh);
  const renameProfile = trpc.budget.renameProfile.useMutation(refresh);
  const duplicateProfile = trpc.budget.duplicateProfile.useMutation(refresh);

  return {
    setActiveProfile,
    createProfile,
    deleteProfile,
    renameProfile,
    duplicateProfile,
  };
}
