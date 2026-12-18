"use client";

import { trpc } from "@/lib/trpc";
import { confirmWithDiff } from "@/components/ui/confirm-dialog";
import {
  SET_EMERGENCY_FUND_LABEL,
  setEmergencyFundChanges,
  setEmergencyFundQuestion,
} from "@/lib/config/display-labels/emergency-fund-mark";
import type { RawGoal } from "./types";

/** Setting a fund as the emergency fund, as a fund card's menu offers it. */
export interface EmergencyFundMark {
  /** Every fund: they decide which can be set. */
  funds: readonly RawGoal[];
  /** Says what changes, then sets the fund once the user agrees. */
  onSet: (fund: RawGoal) => Promise<void>;
}

export function useEmergencyFundMark(
  funds: readonly RawGoal[],
): EmergencyFundMark {
  const utils = trpc.useUtils();
  const setEmergencyFund =
    trpc.savings.savingsGoals.setEmergencyFund.useMutation({
      // The emergency fund also feeds the milestones and the recommendations.
      onSuccess: () => {
        void utils.savings.invalidate();
        void utils.budget.computeActiveSummary.invalidate();
        void utils.milestones.invalidate();
        void utils.projection.readings.invalidate();
      },
    });

  const onSet = async (fund: RawGoal) => {
    const today = funds.find((f) => f.isEmergencyFund);
    const changes = setEmergencyFundChanges(
      { name: fund.name, isLinked: fund.isApiSyncEnabled ?? false },
      today
        ? {
            name: today.name,
            target:
              today.targetAmount === null ? null : Number(today.targetAmount),
            isLinked: today.isApiSyncEnabled ?? false,
          }
        : null,
    );
    const agreed = await confirmWithDiff(
      setEmergencyFundQuestion(fund.name),
      changes,
      SET_EMERGENCY_FUND_LABEL,
    );
    if (agreed) setEmergencyFund.mutate({ id: fund.id });
  };

  return { funds, onSet };
}
