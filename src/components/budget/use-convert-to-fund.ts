"use client";

/**
 * "→ Fund" on a budget item: reads what the conversion does in every Budget
 * Profile, asks with that, then converts. A failed read converts nothing.
 */

import { trpc } from "@/lib/trpc";
import { confirm } from "@/components/ui/confirm-dialog";
import { toast } from "@/lib/hooks/use-toast";
import { friendlyMutationError } from "@/lib/utils/mutation-error";
import {
  CONVERT_TO_FUND_LABEL,
  convertToFundQuestion,
  type FundConversion,
} from "@/lib/config/display-labels/item-to-fund";

type ConvertToGoal = {
  mutate: (input: {
    budgetItemId: number;
    goalName: string;
    targetMode: "ongoing";
  }) => void;
};

export function useConvertToFund(convertToGoal: ConvertToGoal) {
  const utils = trpc.useUtils();
  return async (budgetItemId: number, name: string) => {
    let conversion: FundConversion;
    try {
      conversion = await utils.savings.computeItemToFund.fetch(
        { budgetItemId },
        { staleTime: 0 },
      );
    } catch (error) {
      const message = friendlyMutationError(error);
      if (message) toast.error(message);
      return;
    }
    if (
      await confirm(
        convertToFundQuestion(name, conversion),
        CONVERT_TO_FUND_LABEL,
      )
    )
      convertToGoal.mutate({
        budgetItemId,
        goalName: name,
        targetMode: "ongoing",
      });
  };
}
