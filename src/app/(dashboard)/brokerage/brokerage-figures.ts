import type { DollarBasis } from "@/lib/config/enum-values";
import { viewDeflator } from "@/lib/pure/simulation/dollars";
import { calculateBrokerageGoals } from "@/lib/pure/savings/brokerage-goals";
import { isPortfolioParent } from "@/lib/config/account-types";
import { cardsIn } from "@/lib/pure/contributions/ended-job-money";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { isNotRecorded } from "@/components/contributions/so-far-money";
import { sumBy } from "@/lib/utils/math";
import type { RouterOutputs } from "@/lib/trpc";

/** The page's figures from the projection, the contribution summary and the balances. */
export function brokerageFigures(
  data: NonNullable<RouterOutputs["projection"]["computeProjection"]> & {
    result: NonNullable<
      NonNullable<RouterOutputs["projection"]["computeProjection"]>["result"]
    >;
  },
  contributionData: RouterOutputs["contribution"]["computeSummary"] | undefined,
  brokerageData: RouterOutputs["brokerage"]["computeSummary"] | undefined,
  dollarMode: DollarBasis,
  activeProfileId: number | null,
  contributionProfiles:
    RouterOutputs["contributionProfile"]["list"] | undefined,
  /** Which contributions show. The projection is the plan's in every view. */
  viewMode: ViewMode,
) {
  const brokerageGoalsInput = {
    goals: data.brokerageGoals,
    engineYears: data.result.projectionByYear,
  };
  const brokerageResult = calculateBrokerageGoals(brokerageGoalsInput);

  const portfolioAccounts = contributionData
    ? [
        ...contributionData.people.flatMap((p) =>
          cardsIn(p.accountTypes, viewMode),
        ),
        ...contributionData.jointAccountTypes,
      ].filter((at) => isPortfolioParent(at.parentCategory))
    : [];

  // API balance overlay — per tracked account (two accounts can share a type)
  const apiBalances = (brokerageData?.apiBalances ?? []).filter(
    (ab) => ab.source === "api",
  );
  const budgetLinks = brokerageData?.budgetLinks ?? [];

  const deflate = viewDeflator(dollarMode, data.settings);

  // Null when no account's money so far is recorded: missing, never $0.
  const isUnknown =
    portfolioAccounts.length > 0 &&
    portfolioAccounts.every((at) => isNotRecorded(at, viewMode));
  const totalDirectContribution = isUnknown
    ? null
    : sumBy(portfolioAccounts, (at) => at.views[viewMode].totalContrib);
  // The annual increase as set (year 0 saves none of it).
  const brokerageRamp = data.settings.brokerageContributionIncrease;

  const activeProfileName =
    activeProfileId != null
      ? (contributionProfiles?.find((p) => p.id === activeProfileId)?.name ??
        null)
      : null;
  const hasContextOverrides = activeProfileName != null;

  return {
    brokerageResult,
    portfolioAccounts,
    apiBalances,
    budgetLinks,
    deflate,
    totalDirectContribution,
    brokerageRamp,
    activeProfileName,
    hasContextOverrides,
  };
}
