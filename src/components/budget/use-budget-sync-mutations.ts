"use client";

/**
 * YNAB/API sync mutations. Pull and push (even a failed push) refresh every query: a pull can
 * change the budget the plan reads.
 */

import { trpc } from "@/lib/trpc";
import { toast } from "@/lib/hooks/use-toast";
import { isAdmin, useUser } from "@/lib/context/user-context";
import {
  formatSyncResultToast,
  withStaleLink,
  withUnreadableItems,
  withUnwritableItems,
} from "@/components/ui/sync-result-toast";
import { budgetApiServiceLabel } from "@/lib/config/display-labels";

export function useBudgetSyncMutations() {
  const utils = trpc.useUtils();
  const { data: activeBudgetApi } = trpc.sync.getActiveBudgetApi.useQuery();
  const canTake = isAdmin(useUser());

  const syncFromApi = trpc.budget.syncBudgetFromApi.useMutation({
    onSuccess: (data) => {
      void utils.invalidate();
      toast.success(
        withStaleLink(
          withUnwritableItems(
            formatSyncResultToast(
              data.updated,
              "pull",
              budgetApiServiceLabel(activeBudgetApi),
            ),
            data.skippedUnwritable,
          ),
          data.staleLink,
          canTake,
        ),
      );
    },
  });
  const syncToApi = trpc.budget.syncBudgetToApi.useMutation({
    // A push can stop partway; reload so the page shows what was written.
    // The global toast says what happened.
    onError: () => void utils.invalidate(),
    onSuccess: (data) => {
      void utils.invalidate();
      toast.success(
        withStaleLink(
          withUnreadableItems(
            formatSyncResultToast(
              data.pushed,
              "push",
              budgetApiServiceLabel(data.service),
              data.skippedUnsupported,
              0,
              undefined,
              // Same note-based-template caveat as savings' push — see
              // formatSyncResultToast's requiresManualApply docblock.
              data.service === "actual",
            ),
            data.skipped,
          ),
          data.staleLink,
          canTake,
        ),
      );
    },
  });

  return { syncFromApi, syncToApi };
}
