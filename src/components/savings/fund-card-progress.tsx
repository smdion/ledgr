import { InlineEdit } from "@/components/ui/inline-edit";
import { useToday } from "@/lib/hooks/use-today";
import { currencyOrDash, formatCurrency, formatDate } from "@/lib/utils/format";
import { sumBy } from "@/lib/utils/math";
import type { EfundCardFigures, GoalProjection, RawGoal } from "./types";
import { efundNeededLabel } from "@/lib/config/display-labels/savings";
import type { SavingsPool } from "@/lib/pure/savings/savings-capacity";
import { poolEditFields, poolShareText } from "./savings-pool-edit";
import {
  plannedWithdrawals,
  upcomingOccurrences,
  type PlannedTransaction,
} from "@/lib/pure/savings/savings-projection";

function useUpcomingExpensesNote(rows: PlannedTransaction[], months: number) {
  const occurrences = upcomingOccurrences(rows, useToday(), months);
  const planned = sumBy(plannedWithdrawals(occurrences), (o) => -o.tx.amount);
  if (planned <= 0) return null;
  return (
    <div>
      <div className="text-muted text-xs tabular-nums">
        {formatCurrency(planned)} planned
      </div>
      <div className="text-caption text-muted">in upcoming expenses</div>
    </div>
  );
}

/** One fund's edit in place: the fund, its projection, whether it can be edited and how it saves. */
export type GoalEdit = {
  canEdit: boolean | undefined;
  rawGoal: RawGoal;
  projection: GoalProjection;
  onGoalUpdate: (goalId: number, field: string, value: string) => void;
  onGoalUpdateMulti:
    | ((goalId: number, fields: Record<string, string | null>) => void)
    | undefined;
};

export function FundMonthlySaving({
  goalEdit,
  pool,
  onLockInAllocationPercent,
  lockInAllocationPercentPending,
  onRecalculateAllocation,
  recalculateAllocationPending,
}: {
  goalEdit: GoalEdit;
  pool: SavingsPool;
  onLockInAllocationPercent: (() => void) | undefined;
  lockInAllocationPercentPending: boolean | undefined;
  onRecalculateAllocation: (() => void) | undefined;
  recalculateAllocationPending: boolean | undefined;
}) {
  const { canEdit, rawGoal, projection, onGoalUpdate, onGoalUpdateMulti } =
    goalEdit;
  const share = poolShareText(pool, projection.goalId);
  return (
    <>
      {/* Monthly contribution — inline editable */}
      <div className="border-subtle/50 mt-2.5 flex items-center gap-2 border-t pt-2">
        <span className="text-muted text-xs">Saving</span>
        {canEdit !== false ? (
          <InlineEdit
            type="dollars"
            value={String(projection.monthlyAllocation)}
            onSave={(dollar) => {
              // Typing $ keeps the goal's kind: a % goal stores its new percent too.
              const fields = poolEditFields(pool, projection.goalId, {
                dollars: Number(dollar),
              });
              if (fields && onGoalUpdateMulti) {
                onGoalUpdateMulti(projection.goalId, fields);
              } else {
                onGoalUpdate(projection.goalId, "monthlyContribution", dollar);
              }
            }}
            formatDisplay={(v) => `${formatCurrency(Number(v))}/mo`}
            className="text-sm font-bold text-green-600"
          />
        ) : (
          <span className="text-sm font-bold text-green-600">
            {formatCurrency(projection.monthlyAllocation)}/mo
          </span>
        )}
        {share && <span className="text-caption text-muted">({share})</span>}
        {canEdit !== false && rawGoal.allocationPercent != null && (
          <>
            {onLockInAllocationPercent && (
              <button
                onClick={onLockInAllocationPercent}
                disabled={lockInAllocationPercentPending}
                className="text-caption text-blue-600 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                title="Keep this goal's dollar amount as-is; just update its % to reflect current income"
              >
                {lockInAllocationPercentPending ? "Updating..." : "Update %"}
              </button>
            )}
            {onRecalculateAllocation && (
              <button
                onClick={onRecalculateAllocation}
                disabled={recalculateAllocationPending}
                className="text-caption text-blue-600 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                title={`Recompute this goal's dollar amount from its ${rawGoal.allocationPercent}% allocation and current income`}
              >
                {recalculateAllocationPending
                  ? "Pulling in pay..."
                  : "Pull In Pay"}
              </button>
            )}
          </>
        )}
        {rawGoal.isApiSyncEnabled && (
          <span
            className="text-micro text-blue-600/70"
            title="Push writes a goal target to the linked category in your budget app. It budgets no money."
          >
            → push
          </span>
        )}
      </div>
    </>
  );
}

export function FundProgressAndTargetDate({
  goalEdit,
  savingsGoal,
  progress,
  progressPercent,
  efundResult,
}: {
  goalEdit: GoalEdit;
  savingsGoal: { current: number; target: number };
  progress: number;
  progressPercent: string;
  efundResult: EfundCardFigures | null | undefined;
}) {
  const { canEdit, rawGoal, projection, onGoalUpdate } = goalEdit;
  return (
    <>
      {/* Progress bar — fixed goals and e-fund only */}
      {savingsGoal.target > 0 &&
        (rawGoal.targetMode === "fixed" || rawGoal.isEmergencyFund) && (
          <div className="relative">
            <div className="bg-surface-strong h-3 overflow-hidden rounded-full">
              <div
                className={`h-full rounded-full transition-all ${
                  progress >= 1 ? "bg-green-500" : "bg-blue-500"
                }`}
                style={{ width: `${Math.min(100, progress * 100)}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-muted text-xs font-semibold tabular-nums">
                {progressPercent}%
              </span>
              <span className="text-muted text-xs">
                {rawGoal.isEmergencyFund && efundResult
                  ? efundNeededLabel(efundResult.neededAfterRepay, true)
                  : `${formatCurrency(Math.max(0, savingsGoal.target - savingsGoal.current))} remaining`}
              </span>
            </div>
          </div>
        )}

      {/* Target date — fixed goals only */}
      {rawGoal.targetMode === "fixed" && !rawGoal.isEmergencyFund && (
        <div className="mt-2 flex items-center gap-2">
          <span className="text-muted text-xs">Target date</span>
          {canEdit !== false ? (
            <input
              aria-label="Target date"
              type="date"
              value={rawGoal.targetDate ?? ""}
              onChange={(e) =>
                onGoalUpdate(
                  projection.goalId,
                  "targetDate",
                  e.target.value || "",
                )
              }
              className="border-strong text-secondary border-b bg-transparent px-1 py-0.5 text-xs focus:border-blue-500 focus:outline-none"
            />
          ) : (
            rawGoal.targetDate && (
              <span className="text-secondary text-xs">
                {formatDate(
                  new Date(rawGoal.targetDate + "T00:00:00"),
                  "short",
                )}
              </span>
            )
          )}
          {!rawGoal.targetDate && canEdit === false && (
            <span className="text-muted text-xs italic">not set</span>
          )}
        </div>
      )}
    </>
  );
}

export function FundBalanceHeadline({
  goalEdit,
  efundResult,
  savingsGoal,
  transactions,
}: {
  goalEdit: GoalEdit;
  efundResult: EfundCardFigures | null | undefined;
  savingsGoal: { current: number; target: number };
  transactions: PlannedTransaction[];
}) {
  const { canEdit, rawGoal, projection, onGoalUpdate } = goalEdit;
  const target = rawGoal.targetAmount === null ? null : savingsGoal.target;
  return (
    <>
      <div className="mb-2 flex items-baseline justify-between">
        <div className="flex items-baseline gap-2">
          {rawGoal.isEmergencyFund && efundResult ? (
            <>
              <div>
                <div className="text-caption text-faint mb-0.5">
                  still needed
                </div>
                <span className="text-primary text-3xl font-extrabold tabular-nums">
                  {efundNeededLabel(efundResult.neededAfterRepay)}
                </span>
              </div>
              <span className="text-faint text-lg">/</span>
              <div>
                <div className="text-caption text-faint mb-0.5">target</div>
                <span className="text-muted text-xl tabular-nums">
                  {formatCurrency(efundResult.targetAmount)}
                </span>
              </div>
            </>
          ) : (
            <>
              <span className="text-primary text-3xl font-extrabold tabular-nums">
                {formatCurrency(savingsGoal.current)}
              </span>
              {rawGoal.targetMode === "fixed" && (
                <>
                  <span className="text-faint text-lg">/</span>
                  {canEdit !== false ? (
                    <InlineEdit
                      type="dollars"
                      value={target === null ? "" : String(target)}
                      onSave={(v) =>
                        onGoalUpdate(projection.goalId, "targetAmount", v)
                      }
                      formatDisplay={(v) =>
                        v === "" ? "— set target" : formatCurrency(Number(v))
                      }
                      className="text-muted text-xl"
                    />
                  ) : (
                    <span className="text-muted text-xl">
                      {currencyOrDash(target)}
                    </span>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <div className="text-right">
          {useUpcomingExpensesNote(transactions, projection.balances.length)}
        </div>
      </div>
    </>
  );
}
