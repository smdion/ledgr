"use client";

/** The savings goals and each one's line, judged by the Savings page's rule on the Savings page's
 *  projection: the Dashboard's Savings Goals card and its Basic view read this. */
import { useToday } from "@/lib/hooks/use-today";
import { trpc } from "@/lib/trpc";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { useSavingsProjectionYears } from "@/lib/hooks/use-savings-projection-years";
import type { usePoolInputs } from "@/lib/hooks/use-pool-inputs";
import { SK_EFUND_BUDGET_COLUMN } from "@/lib/constants/settings-keys";
import {
  goalProjectionsOf,
  poolByYearOf,
} from "@/lib/pure/savings/goal-projections";
import {
  monthStarts,
  plannedWithdrawals,
  upcomingOccurrences,
} from "@/lib/pure/savings/savings-projection";
import { sumBy } from "@/lib/utils/math";
import { cardGoalLine, type CardGoalLine } from "./savings-goals-card-status";

export function useGoalLines(
  pay: Pick<
    ReturnType<typeof usePoolInputs>,
    "paycheckData" | "maxMonthlyFunding" | "budgetMonthlyTotal"
  >,
) {
  const now = useToday();
  const [efundBudgetColumn, setEfundBudgetColumn] = useIntegerSetting(
    SK_EFUND_BUDGET_COLUMN,
    -1,
  );
  const summary = trpc.savings.computeSummary.useQuery(
    efundBudgetColumn >= 0
      ? { budgetTierOverride: efundBudgetColumn }
      : undefined,
  );
  const [projectionYears, , yearsLoaded] = useSavingsProjectionYears();
  const { data } = summary;

  /** Null until the summary and the chosen years, which the verdicts read, are in. */
  let goalLines: Map<number, CardGoalLine> | null = null;
  if (data && yearsLoaded) {
    const months = projectionYears * 12;
    const monthDates = monthStarts(now, months);
    const poolByYear = poolByYearOf(
      pay.paycheckData,
      pay.maxMonthlyFunding,
      pay.budgetMonthlyTotal,
      { startYear: now.getFullYear(), projectionYears },
    );
    goalLines = new Map(
      goalProjectionsOf(data, poolByYear, now, months).map((gp) => {
        const rows = data.plannedTransactions.filter(
          (t) => t.goalId === gp.goalId,
        );
        const upcoming = upcomingOccurrences(rows, now, months);
        const planned = plannedWithdrawals(upcoming);
        const totalPlanned = sumBy(planned, (o) => -o.tx.amount);
        return [gp.goalId, cardGoalLine(gp, monthDates, now, totalPlanned)];
      }),
    );
  }
  return { summary, goalLines, projectionYears, setEfundBudgetColumn };
}
