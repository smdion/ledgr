"use client";

/**
 * The household's milestones, judged by the pure engine from queries the
 * dashboard already runs, so the Milestones page and the Checkup agree.
 */
import { useHighIncomeLine } from "@/lib/hooks/use-high-income-line";
import { trpc, type RouterError } from "@/lib/trpc";
import type { BoundaryQuery } from "@/components/ui/query-boundary";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { useContributionSummaryInput } from "@/lib/hooks/use-contribution-summary-input";
import { useYearEndTargetingInput } from "@/lib/hooks/use-year-end-targeting";
import { useDashboardProjection } from "@/lib/hooks/use-dashboard-projection";
import { SK_EFUND_BUDGET_COLUMN } from "@/lib/constants/settings-keys";
import { buildMilestoneInput } from "@/lib/pure/advice/milestones/input";
import {
  evaluateMilestones,
  type MilestoneInput,
  type MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones";

/** The household's milestones: every caller judges the same set. */
export function useMilestones(): {
  isLoading: boolean;
  /** Expected dates are still coming (the projection is computing). */
  projectionLoading: boolean;
  /** The projection and what it waits for, so a page can say when it failed. */
  projectionQueries: readonly BoundaryQuery[];
  /** The first of its queries' load errors. */
  error: RouterError | null;
  /** Fetches the failed queries again (a failed load's Retry). */
  refetch: () => void;
  input: MilestoneInput | null;
  results: MilestoneResult[];
} {
  const contributionInput = useContributionSummaryInput();
  const [efundBudgetColumn] = useIntegerSetting(SK_EFUND_BUDGET_COLUMN, -1);
  const highIncome = useHighIncomeLine();
  const { threshold: highIncomeThreshold, error: highIncomeError } = highIncome;
  const yearEndTargeting = useYearEndTargetingInput();

  const inputs = trpc.milestones.computeInputs.useQuery(yearEndTargeting);
  const contribs = trpc.contribution.computeSummary.useQuery(contributionInput);
  const fullYear = trpc.contribution.computeSummary.useQuery({
    ...contributionInput,
    isFullYear: true,
  });
  const savings = trpc.savings.computeSummary.useQuery(
    efundBudgetColumn >= 0
      ? { budgetTierOverride: efundBudgetColumn }
      : undefined,
  );
  const mortgage = trpc.mortgage.computeActiveSummary.useQuery();
  const projection = useDashboardProjection();
  const holdings = trpc.investments.getHoldingsOverview.useQuery();
  const buyingMonths = trpc.investments.computeBuyingMonths.useQuery();
  const brokerageGoals = trpc.brokerage.listGoals.useQuery();

  // Read again on each visit: many pages' saves move pay or the budget.
  const budgetLeft = trpc.savings.computeMonthlyLeft.useQuery(undefined, {
    staleTime: 0,
  });

  // The projection and holdings only add expected dates and the investing rows: the rest renders
  // without them. The amount left decides a wealth level, so it is waited for, but a failed read
  // only leaves that level and the savings advice's note out.
  const error =
    inputs.error ??
    contribs.error ??
    fullYear.error ??
    savings.error ??
    mortgage.error ??
    highIncomeError;
  // An error isn't still loading — callers that check loading first would
  // otherwise show a skeleton for good.
  const isLoading =
    !error &&
    (inputs.isLoading ||
      contribs.isLoading ||
      fullYear.isLoading ||
      savings.isLoading ||
      mortgage.isLoading ||
      budgetLeft.isLoading ||
      highIncomeThreshold === undefined);
  const projectionLoading = projection.isLoading;
  const projectionQueries = [projection, ...projection.gate];
  const refetch = () => {
    for (const q of [inputs, contribs, fullYear, savings, mortgage])
      if (q.error) void q.refetch();
    if (highIncomeError) highIncome.refetch();
  };
  if (isLoading || error || !inputs.data || highIncomeThreshold === undefined)
    return {
      isLoading,
      projectionLoading,
      projectionQueries,
      error,
      refetch,
      input: null,
      results: [],
    };

  const projectionData = projection.data?.result ? projection.data : null;
  const input = buildMilestoneInput({
    inputs: inputs.data,
    contributions: contribs.data ?? null,
    fullYear: fullYear.data ?? null,
    highIncomeThreshold,
    efund: savings.data?.efund ?? null,
    mortgage: mortgage.data ?? null,
    projection: projectionData?.result
      ? {
          projectionByYear: projectionData.result.projectionByYear,
          annualInflation: Number(projectionData.settings.annualInflation),
        }
      : null,
    holdings: holdings.data ?? null,
    budgetLeft: budgetLeft.error ? null : budgetLeft.data,
    buyingMonths: buyingMonths.data ?? null,
    brokerageGoals:
      brokerageGoals.data?.map((g) => ({
        name: g.name,
        targetYear: g.targetYear,
      })) ?? null,
  });
  return {
    isLoading,
    projectionLoading,
    projectionQueries,
    error,
    refetch,
    input,
    results: evaluateMilestones(input),
  };
}
