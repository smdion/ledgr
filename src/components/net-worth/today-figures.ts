import type { RouterOutputs } from "@/lib/trpc";

type SummaryResult = RouterOutputs["netWorth"]["computeSummary"]["result"];

/** Today's net worth and home value at the chosen basis: market or cost. */
export function todayFigures(
  result: NonNullable<SummaryResult>,
  useMarketValue: boolean,
  homeValueEstimated: number,
) {
  return useMarketValue
    ? {
        displayNetWorth: result.netWorthMarket,
        displayHomeValue: homeValueEstimated,
      }
    : {
        displayNetWorth: result.netWorthCostBasis,
        displayHomeValue: result.homeValueConservative,
      };
}
