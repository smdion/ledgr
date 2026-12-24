/** A run's Today's $ from its own input, where no plan settings are at hand: the fixed-return
 *  plan's flat rate, and a Simulation trial's own path. Dates follow `yearsToFigure`. */
import { planStartOf } from "@/lib/pure/household/household-timeline";
import { runDeflator, yearsToFigure, type Deflate } from "./dollars";

/** Today's $ at the input's flat rate, from its as-of date. */
export const inputDeflator = (input: {
  asOfDate: Date;
  inflationRate: number;
}): Deflate =>
  runDeflator({
    planStart: planStartOf(input.asOfDate),
    annualInflation: input.inflationRate,
  });

/** The price level each year closes at (by year index), on a path known at whole years from the
 *  as-of date: between two of them, the steady rate that joins them. */
export function closingPriceLevels(
  levelAtYear: (wholeYears: number) => number,
  input: { asOfDate: Date },
): (yearIndex: number) => number {
  const start = planStartOf(input.asOfDate);
  return (yearIndex) => {
    const years = yearsToFigure(start, start.year + yearIndex, "end");
    const whole = Math.floor(years);
    const level = levelAtYear(whole);
    if (years === whole) return level;
    return level * Math.pow(levelAtYear(whole + 1) / level, years - whole);
  };
}
