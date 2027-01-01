"use client";

/**
 * Budget item mutations. updateCell/deleteItem/essential toggles are optimistic via
 * useOptimisticMutation. `selectedColumn` is a ref so mutations don't re-bind on column change.
 */

import type { MutableRefObject } from "react";
import { trpc } from "@/lib/trpc";
import { useOptimisticMutation } from "@/lib/hooks/use-optimistic-mutation";
import { storedAmountList } from "@/lib/pure/budget/item-amount";

type Options = {
  /** Live-read of the selected column. Kept as a ref so the mutations
   *  don't need to re-bind on every column change. */
  selectedColumnRef: MutableRefObject<number>;
};

export function useBudgetItemMutations({ selectedColumnRef }: Options) {
  const utils = trpc.useUtils();
  // A refused edit leaves the last answer on screen, and its cancel() stopped any newer one.
  const refreshAll = () => void utils.invalidate();

  // --- Optimistic mutations ---

  const updateCell = useOptimisticMutation(
    trpc.budget.updateItemAmount.useMutation(),
    {
      optimisticUpdate: async (variables) => {
        await utils.budget.computeActiveSummary.cancel();
        const queryInput = { selectedColumn: selectedColumnRef.current };
        const previous = utils.budget.computeActiveSummary.getData(queryInput);
        if (previous && "rawItems" in previous) {
          utils.budget.computeActiveSummary.setData(queryInput, {
            ...previous,
            rawItems: previous.rawItems.map(
              (item: (typeof previous.rawItems)[number]) => {
                if (item.id !== variables.id) return item;
                // Linked items show contribAmounts[col] or contribAmount, so
                // patch those; skip when contribStatus isn't "ok": the edit can be
                // refused or still count as $0, so the refetch shows the result.
                if (item.contributionAccountId) {
                  const status = item.contribStatus?.[variables.colIndex];
                  if (status && status !== "ok") return item;
                  const newContributionAmounts = item.contribAmounts
                    ? [...item.contribAmounts]
                    : null;
                  if (newContributionAmounts) {
                    newContributionAmounts[variables.colIndex] =
                      variables.amount;
                  }
                  return {
                    ...item,
                    contribAmount: variables.amount,
                    contribAmounts: newContributionAmounts,
                  };
                }
                const newAmounts = storedAmountList(item.amounts);
                if (!newAmounts) return item; // not a list: the edit refuses
                newAmounts[variables.colIndex] = variables.amount;
                return { ...item, amounts: newAmounts };
              },
            ),
          });
        }
        return { previous, queryInput };
      },
      rollback: ({ previous, queryInput }) => {
        if (previous) {
          utils.budget.computeActiveSummary.setData(queryInput, previous);
        }
      },
      onRefused: refreshAll,
    },
  );

  const deleteItem = useOptimisticMutation(
    trpc.budget.deleteItem.useMutation(),
    {
      optimisticUpdate: async (variables) => {
        await utils.budget.computeActiveSummary.cancel();
        const queryInput = { selectedColumn: selectedColumnRef.current };
        const previous = utils.budget.computeActiveSummary.getData(queryInput);
        if (previous && "rawItems" in previous) {
          utils.budget.computeActiveSummary.setData(queryInput, {
            ...previous,
            rawItems: previous.rawItems.filter(
              (item: (typeof previous.rawItems)[number]) =>
                item.id !== variables.id,
            ),
          });
        }
        return { previous, queryInput };
      },
      rollback: ({ previous, queryInput }) => {
        if (previous) {
          utils.budget.computeActiveSummary.setData(queryInput, previous);
        }
      },
      onRefused: refreshAll,
    },
  );

  const updateItemEssential = useOptimisticMutation(
    trpc.budget.updateItemEssential.useMutation(),
    {
      optimisticUpdate: async (variables) => {
        await utils.budget.computeActiveSummary.cancel();
        const queryInput = { selectedColumn: selectedColumnRef.current };
        const previous = utils.budget.computeActiveSummary.getData(queryInput);
        if (previous && "rawItems" in previous) {
          utils.budget.computeActiveSummary.setData(queryInput, {
            ...previous,
            rawItems: previous.rawItems.map(
              (item: (typeof previous.rawItems)[number]) =>
                item.id === variables.id
                  ? { ...item, isEssential: variables.isEssential }
                  : item,
            ),
          });
        }
        return { previous, queryInput };
      },
      rollback: ({ previous, queryInput }) => {
        if (previous) {
          utils.budget.computeActiveSummary.setData(queryInput, previous);
        }
      },
      onRefused: refreshAll,
    },
  );

  const updateCategoryEssential = useOptimisticMutation(
    trpc.budget.updateCategoryEssential.useMutation(),
    {
      optimisticUpdate: async (variables) => {
        await utils.budget.computeActiveSummary.cancel();
        const queryInput = { selectedColumn: selectedColumnRef.current };
        const previous = utils.budget.computeActiveSummary.getData(queryInput);
        if (previous && "rawItems" in previous) {
          utils.budget.computeActiveSummary.setData(queryInput, {
            ...previous,
            rawItems: previous.rawItems.map(
              (item: (typeof previous.rawItems)[number]) =>
                item.category === variables.category
                  ? { ...item, isEssential: variables.isEssential }
                  : item,
            ),
          });
        }
        return { previous, queryInput };
      },
      rollback: ({ previous, queryInput }) => {
        if (previous) {
          utils.budget.computeActiveSummary.setData(queryInput, previous);
        }
      },
      onRefused: refreshAll,
    },
  );

  // --- Mutations that show with the refresh ---

  const updateBatch = trpc.budget.updateItemAmounts.useMutation();
  const moveItem = trpc.budget.moveItem.useMutation();
  const reorderItem = trpc.budget.reorderItem.useMutation();
  const reorderCategory = trpc.budget.reorderCategory.useMutation();
  const updateItemsCountsAs = trpc.budget.updateItemsCountsAs.useMutation();
  const createItem = trpc.budget.createItem.useMutation();
  const convertToGoal = trpc.savings.convertBudgetItemToGoal.useMutation();

  return {
    updateCell,
    deleteItem,
    updateItemEssential,
    updateCategoryEssential,
    updateBatch,
    moveItem,
    reorderItem,
    reorderCategory,
    updateItemsCountsAs,
    createItem,
    convertToGoal,
  };
}
