"use client";

/**
 * Budget-category-matching mutations (link/unlink, create from API category, skip, rename, group
 * moves, sync direction). A separate hook so a pending flip doesn't re-render other sections.
 */
import { trpc } from "@/lib/trpc";

export function useIntegrationBudgetMutations() {
  const linkBudget = trpc.budget.linkToApi.useMutation();
  const unlinkBudget = trpc.budget.unlinkFromApi.useMutation();
  const createItem = trpc.budget.createItem.useMutation();
  const skipCategory = trpc.sync.skipCategory.useMutation();
  const unskipCategory = trpc.sync.unskipCategory.useMutation();
  const renameBudgetToApi = trpc.sync.renameBudgetItemToApi.useMutation();
  const renameBudgetApiName = trpc.sync.renameBudgetItemApiName.useMutation();
  const moveBudgetToApiGroup = trpc.sync.moveBudgetItemToApiGroup.useMutation();
  const setBudgetSyncDir = trpc.budget.setSyncDirection.useMutation();

  return {
    linkBudget,
    unlinkBudget,
    createItem,
    skipCategory,
    unskipCategory,
    renameBudgetToApi,
    renameBudgetApiName,
    moveBudgetToApiGroup,
    setBudgetSyncDir,
  };
}
