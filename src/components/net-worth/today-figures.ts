import type { RouterOutputs } from "@/lib/trpc";

type SummaryResult = RouterOutputs["netWorth"]["computeSummary"]["result"];
type Figures<T> = { displayNetWorth: T; displayHomeValue: T };

/** Today's net worth and home value at the chosen basis: market or cost.
 *  Both null with no portfolio snapshot (no result). */
export function todayFigures(
  result: NonNullable<SummaryResult>,
  useMarketValue: boolean,
  homeValueEstimated: number,
): Figures<number>;
export function todayFigures(
  result: SummaryResult,
  useMarketValue: boolean,
  homeValueEstimated: number,
): Figures<number | null>;
export function todayFigures(
  result: SummaryResult,
  useMarketValue: boolean,
  homeValueEstimated: number,
): Figures<number | null> {
  if (!result) return { displayNetWorth: null, displayHomeValue: null };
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
