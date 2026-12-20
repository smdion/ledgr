"use client";

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import type { NewFundForm } from "@/components/savings/types";

const EMPTY_FUND: NewFundForm = {
  name: "",
  targetAmount: "",
  targetMode: "fixed",
  targetDate: "",
  parentGoalId: null,
};

/** The Manage tab's new-fund form. The page calls it, so a half-filled form outlasts a tab
 *  change. */
export function useNewFund() {
  const utils = trpc.useUtils();
  const [showNewFund, setShowNewFund] = useState(false);
  const [newFund, setNewFund] = useState<NewFundForm>(EMPTY_FUND);
  const createGoal = trpc.savings.savingsGoals.create.useMutation({
    onSuccess: () => {
      utils.savings.invalidate();
      setShowNewFund(false);
    },
  });
  /** Saves the form as the fund after the `priority` there are. */
  const createFund = (priority: number) => {
    if (!newFund.name) return;
    createGoal.mutate(
      {
        name: newFund.name,
        parentGoalId: newFund.parentGoalId ?? null,
        targetAmount: newFund.targetAmount || null,
        targetMode: newFund.targetMode,
        targetDate: newFund.targetDate || null,
        isActive: true,
        priority,
      },
      { onSuccess: () => setNewFund(EMPTY_FUND) },
    );
  };
  return {
    showNewFund,
    setShowNewFund,
    newFund,
    setNewFund,
    createGoal,
    createFund,
  };
}
