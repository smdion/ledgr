/** The part of a year's unmet need Portfolio money could cover. */
import { roundToCents } from "../../../utils/math";

type RoutedShortfall = {
  routedUnmetNeed?: number;
  nonRetirementShortfall?: number;
};

/**
 * The part's share comes from routing (its part of routing's shortfall), its
 * amount from the unmet need: routing's figures are in its trial's dollars.
 */
export function portfolioPartOfUnmet(
  route: RoutedShortfall,
  unmetNeed: number,
): number | undefined {
  const { routedUnmetNeed, nonRetirementShortfall: part } = route;
  if (part === undefined) return undefined;
  if (routedUnmetNeed === undefined || !(routedUnmetNeed > 0))
    throw new Error(
      `A shortfall part of ${part} with no routing shortfall (${routedUnmetNeed})`,
    );
  return roundToCents(unmetNeed * Math.min(1, part / routedUnmetNeed));
}
