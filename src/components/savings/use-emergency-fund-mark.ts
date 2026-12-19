"use client";

import { trpc } from "@/lib/trpc";
import { confirmWithDiff } from "@/components/ui/confirm-dialog";
import {
  MAKE_ORDINARY_FUND_LABEL,
  SET_EMERGENCY_FUND_LABEL,
  makeOrdinaryFundChanges,
  makeOrdinaryFundQuestion,
  setEmergencyFundChanges,
  setEmergencyFundQuestion,
  type FundToWord,
} from "@/lib/config/display-labels/emergency-fund-mark";
import type { RawGoal } from "./types";

/** Setting the emergency fund, and making it ordinary. Each says what
 *  changes, then saves once the user agrees. */
export interface EmergencyFundMark {
  /** Every fund: they decide which can be set. */
  funds: readonly RawGoal[];
  onSet: (fund: RawGoal) => Promise<void>;
  onMakeOrdinary: (fund: RawGoal) => Promise<void>;
}

const worded = (fund: RawGoal): FundToWord => ({
  name: fund.name,
  target: fund.targetAmount === null ? null : Number(fund.targetAmount),
  isLinked: fund.isApiSyncEnabled ?? false,
});

export function useEmergencyFundMark(
  funds: readonly RawGoal[],
): EmergencyFundMark {
  const utils = trpc.useUtils();
  // The emergency fund also feeds the milestones and the recommendations.
  const onSuccess = () => {
    void utils.savings.invalidate();
    void utils.budget.computeActiveSummary.invalidate();
    void utils.milestones.invalidate();
    void utils.projection.readings.invalidate();
  };
  const { savingsGoals } = trpc.savings;
  const set = savingsGoals.setEmergencyFund.useMutation({ onSuccess });
  const clear = savingsGoals.clearEmergencyFund.useMutation({ onSuccess });

  const onSet = async (fund: RawGoal) => {
    const today = funds.find((f) => f.isEmergencyFund);
    const agreed = await confirmWithDiff(
      setEmergencyFundQuestion(fund.name),
      setEmergencyFundChanges(worded(fund), today ? worded(today) : null),
      SET_EMERGENCY_FUND_LABEL,
    );
    if (agreed) set.mutate({ id: fund.id });
  };

  const onMakeOrdinary = async (fund: RawGoal) => {
    const agreed = await confirmWithDiff(
      makeOrdinaryFundQuestion(fund.name),
      makeOrdinaryFundChanges(worded(fund)),
      MAKE_ORDINARY_FUND_LABEL,
    );
    if (agreed) clear.mutate({ id: fund.id });
  };

  return { funds, onSet, onMakeOrdinary };
}
