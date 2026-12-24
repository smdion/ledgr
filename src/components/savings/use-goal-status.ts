import { useToday } from "@/lib/hooks/use-today";
import { efundNeedKind } from "@/lib/config/display-labels/savings";
import type { PlannedTransaction } from "@/lib/pure/savings/savings-projection";
import type { EfundCardFigures, GoalProjection, RawGoal } from "./types";

export interface SavingsGoalSummary {
  goalId: number;
  name: string;
  monthlyAllocation: number;
  current: number;
  target: number;
  progress: number;
  monthsToTarget: number | null;
}

/** A goal's status badge, as of the household's day. */
export function useGoalStatus(
  savingsGoal: SavingsGoalSummary,
  rawGoal: RawGoal,
  projection: GoalProjection,
  transactions: PlannedTransaction[],
  efundResult?: EfundCardFigures | null,
): { label: string; color: string; bgColor: string; borderColor: string } {
  const today = useToday();
  // Balance goes negative — needs attention regardless
  const goesNegative = projection.balances.some((b) => b < 0);
  if (goesNegative) {
    return {
      label: "Needs attention",
      color: "text-red-600",
      bgColor: "bg-red-100",
      borderColor: "border-red-200",
    };
  }

  // Bucket — free-form holding fund with no target
  if (rawGoal.targetMode === "bucket") {
    return {
      label: "Bucket",
      color: "text-muted",
      bgColor: "bg-surface-elevated",
      borderColor: "border-strong/50",
    };
  }

  // Emergency fund against its target; with $0 essentials it has none and
  // reads as a fund with no target below.
  const efundNeed =
    rawGoal.isEmergencyFund &&
    efundNeedKind(efundResult?.neededAfterRepay ?? null);
  if (efundNeed === "funded") {
    return {
      label: "Funded",
      color: "text-green-600",
      bgColor: "bg-green-100",
      borderColor: "border-green-200",
    };
  }
  if (efundNeed === "short") {
    if (savingsGoal.monthlyAllocation > 0) {
      return {
        label: "In progress",
        color: "text-blue-600",
        bgColor: "bg-blue-100",
        borderColor: "border-blue-200",
      };
    }
    return {
      label: "Not funded",
      color: "text-muted",
      bgColor: "bg-surface-elevated",
      borderColor: "border-strong/50",
    };
  }

  // Fixed sinking funds — one-time target (ongoing goals have no fixed target)
  if (rawGoal.targetMode === "fixed" && savingsGoal.target > 0) {
    if (savingsGoal.current >= savingsGoal.target) {
      return {
        label: "Funded",
        color: "text-green-600",
        bgColor: "bg-green-100",
        borderColor: "border-green-200",
      };
    }
    // No target date (or past) means the target is "now" — treat as behind
    const { targetDate } = rawGoal;
    if (!targetDate || new Date(targetDate + "T00:00:00") <= today) {
      return {
        label: "Behind",
        color: "text-red-600",
        bgColor: "bg-red-100",
        borderColor: "border-red-200",
      };
    }
    if (savingsGoal.monthlyAllocation > 0) {
      return {
        label: "On track",
        color: "text-blue-600",
        bgColor: "bg-blue-100",
        borderColor: "border-blue-200",
      };
    }
    return {
      label: "No contribution",
      color: "text-amber-600",
      bgColor: "bg-amber-100",
      borderColor: "border-amber-200",
    };
  }

  // Sinking funds without a target — just accumulating
  const hasPlannedExpenses = transactions.some((t) => t.amount < 0);
  if (hasPlannedExpenses && savingsGoal.monthlyAllocation > 0) {
    return {
      label: "On track",
      color: "text-green-600",
      bgColor: "bg-green-100",
      borderColor: "border-green-200",
    };
  }
  if (savingsGoal.monthlyAllocation > 0) {
    return {
      label: "Accumulating",
      color: "text-blue-600",
      bgColor: "bg-blue-100",
      borderColor: "border-blue-200",
    };
  }
  return {
    label: "Not funded",
    color: "text-faint",
    bgColor: "bg-surface-elevated/40",
    borderColor: "border/50",
  };
}
