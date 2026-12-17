// The Simulation card's tile tips and the Yearly Income Stability words, apart from simulation.ts:
// the Budget and Profiles pages read that file for the Mix chip, and only Retirement reads these.
import { formatPercent } from "@/lib/utils/percent";
import { RAISE_WORDS } from "./retirement-projection";

/** The Simulation card's inflation tile tip: where each trial's inflation draw goes, and how
 *  each kind of strategy grows spending against it (rates are fractions). */
export const inflationTileTip = (spread: number, raise: number) =>
  `Your inflation rate, varied in each trial (±${formatPercent(spread, 2)} standard deviation a year). Each year of a trial draws its own inflation, carried through prices, Social Security, tax brackets and today's dollars. A raise strategy grows spending by your ${RAISE_WORDS.spending} (${formatPercent(raise, 2)}, in dollars) in place of inflation, moved by each year's draw so the gap holds. Others grow by inflation (Spending Decline less its decline) or re-size from the balance. A guardrail strategy like "Forgo Inflation After Loss" can skip that year's raise after a bad market year.`;

/** What Yearly Income Stability measures each year's withdrawal against, by view and strategy. */
export const STABILITY_BASELINE = {
  raise: "the year-by-year target",
  noRaise: "the first drawing year's withdrawal, grown by inflation",
  budget: "Retirement budget (inflation-adjusted)",
} as const;

/** The stability column's help for the strategy view. */
export const STRATEGY_STABILITY_TIP = `% of scenarios where spending never drops below 75% of its baseline: ${STABILITY_BASELINE.raise}, or, with no raises, ${STABILITY_BASELINE.noRaise}. Measures self-consistency.`;
