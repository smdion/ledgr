"use client";

/** The seven questions of the Dashboard's Basic view, each with the figures of the page it links
 *  to. A question waits only on its own queries, so a slow or failed one leaves the rest. */
import { trpc } from "@/lib/trpc";
import {
  queryPending,
  type QueryBoundaryProps,
} from "@/components/ui/query-boundary";
import type { BasicQuestionId } from "@/lib/config/display-labels/basic-dashboard";
import { useDashboardProjection } from "@/lib/hooks/use-dashboard-projection";
import type { useMilestones } from "@/lib/hooks/use-milestones";
import { usePoolInputs } from "@/lib/hooks/use-pool-inputs";
import { useSavingsRateReading } from "@/lib/hooks/use-savings-rate-reading";
import { spentThisMonth } from "@/lib/pure/budget/spent-this-month";
import { monthlyTakeHomes } from "@/lib/pure/paycheck/monthly-take-home";
import { wholeDollarMonth } from "@/lib/pure/savings/savings-capacity";
import { sumBy } from "@/lib/utils/math";
import { retirementCardFigures } from "../retirement-card-figures";
import { planDuration } from "../retirement-card-stats";
import { useGoalLines } from "../use-goal-lines";
import {
  budgetAnswer,
  goalsAnswer,
  independenceAnswer,
  moneyLastsAnswer,
  projectionNeeds,
  savingAnswer,
  surpriseAnswer,
  takeHomeAnswer,
  whyNoPay,
  type Answer,
} from "./basic-answers";

/** An answer, or while its queries load or after one fails, those queries. */
export type AnswerState =
  Answer | { kind: "pending"; query: QueryBoundaryProps["query"] };

const answered = (
  query: QueryBoundaryProps["query"],
  answer: () => Answer | undefined,
): AnswerState =>
  (queryPending(query) ? undefined : answer()) ?? { kind: "pending", query };

export function useBasicAnswers(
  milestones: ReturnType<typeof useMilestones>,
): Record<BasicQuestionId, AnswerState> {
  const pool = usePoolInputs();
  const { summary, goalLines } = useGoalLines(pool);
  const actuals = trpc.budget.listApiActuals.useQuery();
  // Judged against a yearly goal, so on a full year whatever the view buttons say.
  const { reading: savingsRate } = useSavingsRateReading({ isFullYear: true });
  const projection = useDashboardProjection();
  // Peek-only: always re-read, so a Simulation run on the Retirement page shows here.
  const verdict = trpc.projection.readings.getPlanVerdict.useQuery(
    projection.engineInput,
    { staleTime: 0, enabled: projection.ready },
  );
  const plan = [projection, ...projection.gate];
  const milestone = (id: string) => milestones.results.find((r) => r.id === id);

  const takeHomes = monthlyTakeHomes(pool.paycheckData?.people ?? []);
  const noPay = whyNoPay(
    pool.paycheckData?.lacksSalaryProfile ?? false,
    milestones.input,
  );
  // With no pay, the milestones and the plan tell a retired household from one with a job to add.
  const payQueries = [
    pool.paycheck,
    ...(pool.paycheckData && takeHomes.length === 0
      ? [milestones, ...plan]
      : []),
  ];
  const pay =
    takeHomes.length === 0
      ? noPay
      : {
          names: takeHomes.map((t) => t.person.person.name),
          month: wholeDollarMonth(
            takeHomes.map((t) => t.monthly),
            pool.maxMonthlyFunding,
          ),
        };

  const planned = projection.data;
  const notConfigured =
    planned && "notConfigured" in planned ? planned.notConfigured : null;

  return {
    takeHome: answered(payQueries, () => takeHomeAnswer(pay)),
    budget: answered([...payQueries, pool.budget, summary, actuals], () =>
      budgetAnswer({
        pay,
        // A new budget's lines are all $0: nothing is budgeted until one has an amount.
        budgetMonthlyTotal: pool.budgetMonthlyTotal || null,
        toGoals: sumBy(
          summary.data?.savings.goals ?? [],
          (g) => g.monthlyAllocation,
        ),
        spentShare: spentThisMonth(actuals.data)?.share ?? null,
      }),
    ),
    surprise: answered([milestones, summary], () =>
      surpriseAnswer(milestone("emergencyFund"), summary.data?.efund ?? null),
    ),
    saving: answered(
      [
        savingsRate,
        ...(savingsRate.data?.leads === "none"
          ? [pool.paycheck, milestones, ...plan]
          : []),
      ],
      () => savingsRate.data && savingAnswer(savingsRate.data, noPay),
    ),
    goals: answered([summary, pool.paycheck, pool.budget], () => {
      if (!summary.data || !goalLines) return undefined;
      const rows = new Map(summary.data.goals.map((g) => [g.id, g]));
      return goalsAnswer(
        summary.data.savings.goals.flatMap(({ goalId, name }) => {
          const goal = rows.get(goalId);
          const line = goalLines.get(goalId);
          // A part of another goal shows under it on the Savings page.
          if (!goal || !line || goal.parentGoalId !== null) return [];
          if (goal.isEmergencyFund && line.kind !== "overdrawn") return [];
          return [{ goalId, name, line }];
        }),
      );
    }),
    moneyLasts: answered([...plan, verdict], () => {
      if (!planned?.result) return projectionNeeds(notConfigured);
      const figures = retirementCardFigures(planned, undefined);
      const duration = planDuration(verdict.data, figures.endAge);
      return duration && verdict.data
        ? moneyLastsAnswer(duration, verdict.data, figures)
        : projectionNeeds(null);
    }),
    // Its pace comes from the projection.
    independence: answered([milestones, ...plan], () =>
      independenceAnswer(milestone("fi"), notConfigured),
    ),
  };
}
