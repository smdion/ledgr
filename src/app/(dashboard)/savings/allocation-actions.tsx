/** The Allocations tab's bulk buttons: update percents, pull in new pay, push monthly targets. */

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
    <div className="flex justify-end gap-2">
      {rawGoals.some((g) => g.allocationPercent != null) && (
        <>
          <button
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
            className="text-label border-surface-strong bg-surface-elevated text-faint hover:text-primary hover:bg-surface-strong rounded border px-2.5 py-1 transition-colors disabled:opacity-50"
            title="Keep every percentage-based goal's dollar amount as-is; just update its % to reflect current income"
          >
            {apiSync.lockInAllocationPercent.isPending
              ? "Updating..."
              : "Update % (dollar unchanged)"}
          </button>
          <button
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
            className="text-label border-surface-strong bg-surface-elevated text-faint hover:text-primary hover:bg-surface-strong rounded border px-2.5 py-1 transition-colors disabled:opacity-50"
            title="Preview and recompute every percentage-based goal's dollar amount from current income"
          >
            {apiSync.recalculateAllocation.isPending
              ? "Pulling in pay..."
              : "Pull In New Pay →"}
          </button>
        </>
      )}
      {apiBalancesData?.service && (
        <button
          onClick={() =>
            apiSync.buildPushAllPreview(
              rawGoals,
              apiBalanceMap,
              efund?.targetAmount ?? undefined,
              pool,
            )
          }
          disabled={apiSync.pushToApiPending}
          className="text-label border-surface-strong bg-surface-elevated text-faint hover:text-primary hover:bg-surface-strong rounded border px-2.5 py-1 transition-colors disabled:opacity-50"
          title="Push monthly allocation amounts as budget API goal targets"
        >
          {apiSync.pushToApiPending ? "Pushing..." : "Push Monthly Targets →"}
        </button>
      )}
    </div>
  );
}
