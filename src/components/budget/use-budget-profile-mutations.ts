"use client";

/**
 * Budget profile mutations: each invalidates listProfileChoices and computeProfileTotals on success;
 * set-active and create also bust computeActiveSummary.
 */

import { trpc } from "@/lib/trpc";
import { useInvalidateBudget } from "./use-invalidate-budget";

export function useBudgetProfileMutations() {
  const { invalidateProfiles, invalidateSummaryAndProfiles } =
    useInvalidateBudget();

  const setActiveProfile = trpc.budget.setActiveProfile.useMutation({
    onSuccess: invalidateSummaryAndProfiles,
  });
  // An install's first profile is created active.
  const createProfile = trpc.budget.createProfile.useMutation({
    onSuccess: invalidateSummaryAndProfiles,
  });
  const deleteProfile = trpc.budget.deleteProfile.useMutation({
    onSuccess: invalidateProfiles,
  });
  const renameProfile = trpc.budget.renameProfile.useMutation({
    onSuccess: invalidateProfiles,
  });
  const duplicateProfile = trpc.budget.duplicateProfile.useMutation({
    onSuccess: invalidateProfiles,
  });

  return {
    setActiveProfile,
    createProfile,
    deleteProfile,
    renameProfile,
    duplicateProfile,
  };
}
