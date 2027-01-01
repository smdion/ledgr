"use client";

import { trpc } from "@/lib/trpc";
import { WAITS_FOR_REFRESH } from "@/lib/refresh-after-save";
import { parsePositiveInt } from "@/lib/utils/math";
import { type PlannedTxForm } from "./types";

function parseRecurrence(form: PlannedTxForm): number | null {
  if (!form.isRecurring || !form.recurrenceMonths) return null;
  return parsePositiveInt(form.recurrenceMonths);
}

export function useUpdatePlannedTx() {
  const mut =
    trpc.savings.plannedTransactions.update.useMutation(WAITS_FOR_REFRESH);

  const onUpdateTx = async (id: number, form: PlannedTxForm): Promise<void> => {
    await mut.mutateAsync({
      id,
      goalId: form.goalId,
      transactionDate: form.transactionDate,
      amount: form.amount,
      description: form.description,
      isRecurring: form.isRecurring,
      recurrenceMonths: parseRecurrence(form),
    });
  };

  return { onUpdateTx, isPending: mut.isPending };
}
