"use client";

/**
 * Sinking-fund matching mutations (link/unlink goals, rename, emergency-fund reimbursement
 * category). A separate hook so a pending flip doesn't re-render other sections.
 */
import { trpc } from "@/lib/trpc";

export function useIntegrationSavingsMutations() {
  const linkSavings = trpc.savings.linkGoalToApi.useMutation();
  const unlinkSavings = trpc.savings.unlinkGoalFromApi.useMutation();
  const renameSavingsToApi = trpc.sync.renameSavingsGoalToApi.useMutation();
  const renameSavingsApiName = trpc.sync.renameSavingsGoalApiName.useMutation();
  const linkReimbursement =
    trpc.savings.linkReimbursementCategory.useMutation();
  const createGoal = trpc.savings.savingsGoals.create.useMutation();

  return {
    linkSavings,
    unlinkSavings,
    renameSavingsToApi,
    renameSavingsApiName,
    linkReimbursement,
    createGoal,
  };
}

export type IntegrationSavingsMutations = ReturnType<
  typeof useIntegrationSavingsMutations
>;
