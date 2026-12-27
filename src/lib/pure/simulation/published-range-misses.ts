/**
 * Which of a set of class figures sit outside the ranges institutions publish
 * (published-ranges.ts).
 */
import type { ForecastClass } from "@/lib/config/class-forecasts";
import { PUBLISHED_RANGES } from "@/lib/config/published-ranges";
import { withInflation } from "./inflation-rate";

/** A class's compounded yearly return and its yearly volatility, as fractions. */
type ClassFigures = { compounded: number; volatility: number };

/** One figure outside its published range: the class, which figure, the figure as checked, and
 *  the side of the range it falls on. */
export type RangeMiss = {
  assetClass: ForecastClass;
  figure: "return" | "volatility";
  value: number;
  side: "above" | "below";
};

/** How far past a limit a figure can sit and still count as on it: compounding leaves float noise. */
const ON_LIMIT = 1e-9;

/** Each published class's two figures checked against its ranges, in the table's order. The
 *  ranges include about 2% inflation, so a return gets `addedInflation` first: 0 for a return
 *  that already includes it, the inflation the ranges assume for one above inflation. */
export function publishedRangeMisses(
  figures: Readonly<Record<ForecastClass, ClassFigures>>,
  addedInflation: number,
): RangeMiss[] {
  return PUBLISHED_RANGES.flatMap((range) => {
    const { compounded, volatility } = figures[range.assetClass];
    const checks = [
      {
        figure: "return",
        value: withInflation(compounded, addedInflation),
        limits: range.return,
      },
      { figure: "volatility", value: volatility, limits: range.volatility },
    ] as const;
    return checks.flatMap(({ figure, value, limits }): RangeMiss[] => {
      const assetClass = range.assetClass;
      if (value > limits.max + ON_LIMIT)
        return [{ assetClass, figure, value, side: "above" }];
      if (value < limits.min - ON_LIMIT)
        return [{ assetClass, figure, value, side: "below" }];
      return [];
    });
  });
}
