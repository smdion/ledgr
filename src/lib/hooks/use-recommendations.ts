"use client";

/**
 * The household's ranked recommendations, less dismissed or snoozed ones. The
 * Recommendations page and the dashboard Checkup both read this so counts agree.
 */
import { useContributionSummaryInput } from "@/lib/hooks/use-contribution-summary-input";
import { useMilestones } from "@/lib/hooks/use-milestones";
import { usePlanEngineInput } from "@/lib/hooks/use-plan-engine-input";
import { trpc } from "@/lib/trpc";
import { capRecommendations } from "@/lib/hooks/use-top-paycheck-action";
import { useRecommendationDismissals } from "@/lib/hooks/use-recommendation-dismissals";
import { useDataSourceStatuses } from "@/lib/hooks/use-data-source-statuses";
import {
  recommendationsFromDataSources,
  recommendationsFromFilingStatus,
  recommendationsFromSocialSecurity,
} from "@/lib/pure/advice/recommendations-data";
import { useHouseholdIncomeSummary } from "@/lib/hooks/use-household-income-summary";
import { budgetApiServiceLabel } from "@/lib/config/display-labels";
import { useRothIra } from "@/lib/hooks/use-roth-ira";
import { recommendationsFromRothIra } from "@/lib/pure/advice/recommendations-roth";
import { useInvestingFindings } from "@/lib/hooks/use-investing-findings";
import { recommendationsFromCash } from "@/lib/pure/advice/recommendations-cash";
import { classesUnderTarget } from "@/lib/pure/advice/milestones/investing";
import { recommendationsFromFunds } from "@/lib/pure/advice/recommendations-funds";
import { recommendationsFromPlanSettings } from "@/lib/pure/advice/recommendations-plan";
import {
  openFooSteps,
  rankRecommendations,
  recommendationsFromMilestones,
  type Recommendation,
} from "@/lib/pure/advice/recommendations";

export function useRecommendations(): Omit<
  ReturnType<typeof useMilestones>,
  "error"
> & {
  /** The first failed query's error, whatever its type. */
  error: unknown;
  recommendations: Recommendation[];
  dismissed: Recommendation[];
} {
  const milestones = useMilestones();
  const { split, today } = useRecommendationDismissals();
  const data = useDataSourceStatuses();
  const income = useHouseholdIncomeSummary();
  const roth = useRothIra(income);
  const cash = useInvestingFindings();
  const contribs = trpc.contribution.computeSummary.useQuery(
    useContributionSummaryInput(),
  );
  // The plan settings reading for the plan input the page's Projection sends, so it shares that
  // request's run; it peeks the Simulation and never starts one.
  const planInput = usePlanEngineInput();
  const plan = trpc.projection.readings.getPlanSettings.useQuery(
    planInput.input,
    { enabled: planInput.ready },
  );
  const all = [
    ...capRecommendations(contribs.data, today),
    // A fund the cheaper-equivalent item already names (with its saving)
    // isn't repeated by the fund-costs milestone.
    ...recommendationsFromMilestones(
      milestones.results,
      new Set(cash.cheaper.map((f) => f.fund)),
    ),
    ...recommendationsFromDataSources(data.statuses, (s) =>
      s.source.key === "budgetApi"
        ? budgetApiServiceLabel(data.syncStatus?.service)
        : s.source.label,
    ),
    ...recommendationsFromFilingStatus(income.data?.filingStatus),
    ...recommendationsFromSocialSecurity(plan.data?.socialSecurityMark),
    ...recommendationsFromRothIra(
      roth.view,
      roth.taxYear ?? Number(today.slice(0, 4)),
      today,
      openFooSteps(milestones.results),
    ),
    ...recommendationsFromCash({
      ...cash,
      underTarget: classesUnderTarget(milestones.input?.holdings ?? null),
      investedAssets: investedNow(milestones.input?.years),
    }),
    ...recommendationsFromFunds(cash),
    ...recommendationsFromPlanSettings(plan.data?.simulation),
  ];
  // Ranked after dismissals: a dismissed FOO step leaves the next one first.
  const { shown, dismissed } = split(all);
  // A failed contributions, plan or income query shows its error. The Roth and investing
  // reads report no error.
  const failed = [contribs, plan, income, ...planInput.gate].filter(
    (q) => q.error,
  );
  const error = milestones.error ?? failed[0]?.error ?? null;
  return {
    ...milestones,
    error,
    refetch: () => {
      milestones.refetch();
      for (const q of failed) void q.refetch();
    },
    // Wait for the data-source checks too, or "Nothing to do" flashes
    // before the "Keep data current" items arrive.
    isLoading:
      !error &&
      (milestones.isLoading ||
        !data.loaded ||
        roth.isLoading ||
        cash.isLoading ||
        contribs.isLoading ||
        !planInput.ready ||
        plan.isLoading),
    recommendations: rankRecommendations(shown),
    dismissed,
  };
}

/** The household's invested money now: the current year's liquid
 *  investments less its cash. */
function investedNow(
  years:
    readonly { isCurrent: boolean; liquid: number; cash: number }[] | undefined,
): number | undefined {
  const now = years?.find((y) => y.isCurrent);
  return now ? now.liquid - now.cash : undefined;
}
