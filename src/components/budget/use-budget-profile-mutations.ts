"use client";

/** Budget profile mutations. */

import { trpc } from "@/lib/trpc";

export function useBudgetProfileMutations() {
  const setActiveProfile = trpc.budget.setActiveProfile.useMutation();
  const createProfile = trpc.budget.createProfile.useMutation();
  const deleteProfile = trpc.budget.deleteProfile.useMutation();
  const renameProfile = trpc.budget.renameProfile.useMutation();
  const duplicateProfile = trpc.budget.duplicateProfile.useMutation();

  return {
    setActiveProfile,
    createProfile,
    deleteProfile,
    renameProfile,
    duplicateProfile,
  };
}
