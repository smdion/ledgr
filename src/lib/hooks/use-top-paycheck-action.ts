"use client";

/** The Contributions page's one to-do line. Apart from use-recommendations.ts, so the page
 *  doesn't load the other recommendation sources. */
import { useContributionSummaryInput } from "@/lib/hooks/use-contribution-summary-input";
import { useMilestones } from "@/lib/hooks/use-milestones";
import { useRecommendationDismissals } from "@/lib/hooks/use-recommendation-dismissals";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import {
  rankRecommendations,
  recommendationsFromMilestones,
  type Recommendation,
} from "@/lib/pure/advice/recommendations";
import { recommendationsFromCaps } from "@/lib/pure/advice/recommendations-caps";

/**
 * The top Paycheck to-do the Recommendations page leads with, never one under "After that". Only
 * the IRS caps and the milestones write Paycheck items, and the milestones set the lead FOO step,
 * so ranking those alone places each Paycheck item as the whole set does.
 */
export function useTopPaycheckAction(): Recommendation | null {
  const { results } = useMilestones();
  const { split, today } = useRecommendationDismissals();
  const contribs = trpc.contribution.computeSummary.useQuery(
    useContributionSummaryInput(),
  );
  const { shown } = split([
    ...capRecommendations(contribs.data, today),
    ...recommendationsFromMilestones(results),
  ]);
  return (
    rankRecommendations(shown).find((r) => r.area === "paycheck" && !r.later) ??
    null
  );
}

/** The IRS-limit items from the contribution summary, per person and joint. */
export function capRecommendations(
  data: RouterOutputs["contribution"]["computeSummary"] | undefined,
  today: string,
): Recommendation[] {
  return recommendationsFromCaps(
    [
      ...(data?.people ?? []).map((p) => ({
        personId: p.person.id,
        personName: p.person.name,
        accountTypes: p.accountTypes,
      })),
      {
        personId: null,
        personName: null,
        accountTypes: data?.jointAccountTypes ?? [],
      },
    ],
    Number(today.slice(0, 4)),
  );
}
