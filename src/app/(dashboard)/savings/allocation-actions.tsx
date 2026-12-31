/** The Allocations tab's bulk buttons: update percents, pull in new pay, push monthly targets. */

import { Button } from "@/components/ui/button";
import type { RouterOutputs } from "@/lib/trpc";
import type {
  RecalcIncomeParams,
  useApiSync,
} from "@/components/savings/api-sync-section";
import type { SyncedBalances } from "@/components/savings/goal-target-preview";
import type { SavingsPool } from "@/lib/pure/savings/savings-capacity";

type AllocationActionsProps = {
  rawGoals: RouterOutputs["savings"]["computeSummary"]["goals"];
  efund: RouterOutputs["savings"]["computeSummary"]["efund"];
  apiBalancesData: RouterOutputs["savings"]["listApiBalances"] | undefined;
  apiBalanceMap: SyncedBalances;
  apiSync: ReturnType<typeof useApiSync>;
  pool: SavingsPool;
  activeProfileId: number | null;
  recalcIncomeParams: RecalcIncomeParams;
};

export function AllocationActions({
  rawGoals,
  efund,
  apiBalancesData,
  apiBalanceMap,
  apiSync,
  pool,
  activeProfileId,
  recalcIncomeParams,
}: AllocationActionsProps) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {rawGoals.some((g) => g.allocationPercent != null) && (
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              apiSync.buildLockInAllPreview(
                rawGoals,
                pool,
                undefined,
                activeProfileId ?? undefined,
                recalcIncomeParams,
              )
            }
            disabled={apiSync.lockInAllocationPercent.isPending}
            title="Keep every percentage-based goal's dollar amount as-is; just update its % to reflect current income"
          >
            {apiSync.lockInAllocationPercent.isPending
              ? "Updating..."
              : "Update % (dollar unchanged)"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              apiSync.buildRecalculateAllPreview(
                rawGoals,
                pool,
                undefined,
                activeProfileId ?? undefined,
                recalcIncomeParams,
              )
            }
            disabled={apiSync.recalculateAllocation.isPending}
            title="Preview and recompute every percentage-based goal's dollar amount from current income"
          >
            {apiSync.recalculateAllocation.isPending
              ? "Pulling in pay..."
              : "Pull In New Pay →"}
          </Button>
        </>
      )}
      {apiBalancesData?.service && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            apiSync.buildPushAllPreview(
              rawGoals,
              apiBalanceMap,
              efund?.targetAmount ?? undefined,
              pool,
            )
          }
          disabled={apiSync.pushToApiPending}
          title="Push monthly allocation amounts as budget API goal targets"
        >
          {apiSync.pushToApiPending ? "Pushing..." : "Push Monthly Targets →"}
        </Button>
      )}
    </div>
  );
}
