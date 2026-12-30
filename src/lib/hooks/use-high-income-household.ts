"use client";

/**
 * Whether this year's pay (salary, bonus and cash other pay, everyone) reaches
 * the high-income line, which every match switch reads. Undefined until both
 * are known; `summary` is the contribution summary it read, and `queries` go in
 * the caller's pending gate.
 */
import { trpc } from "@/lib/trpc";
import { useHighIncomeLine } from "@/lib/hooks/use-high-income-line";
import { useContributionSummaryInput } from "@/lib/hooks/use-contribution-summary-input";
import {
  householdTotalCompensation,
  isHighIncomeHousehold,
} from "@/lib/pure/contributions/savings-rate";

export function useHighIncomeHousehold() {
  const line = useHighIncomeLine();
  const summary = trpc.contribution.computeSummary.useQuery(
    useContributionSummaryInput(),
  );
  const highIncome =
    summary.data === undefined || line.threshold === undefined
      ? undefined
      : isHighIncomeHousehold(
          householdTotalCompensation(summary.data.people),
          line.threshold,
        );
  return { highIncome, summary: summary.data, queries: [summary, line] };
}
