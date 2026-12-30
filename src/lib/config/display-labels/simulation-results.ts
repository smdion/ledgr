// The Simulation card's tile tips and the stability words, apart from simulation.ts, which the
// Mix chip reads. Retirement and the Strategy Guide read these.
import {
  DEFAULT_SIMULATION,
  SIMULATION_SPENDING_STABILITY_THRESHOLD,
} from "@/lib/constants";
import { STABILITY_FLOOR } from "@/lib/config/strategy-guide-text";
import { formatPercent } from "@/lib/utils/percent";
import type { SimulationTaxMode } from "@/lib/constants/simulation-tax-modes";
import {
  SIMULATION_RUN_FIELD_NAMES,
  SIMULATION_RUN_SETTINGS_LABELS,
} from "./simulation-run-settings";
import { RAISE_WORDS, spendingRaiseText } from "./retirement-projection";

/** The Simulation card's inflation tile tip: where each trial's inflation draw goes, and how
 *  each kind of strategy grows spending against it (rates are fractions; a null raise follows inflation). */
export const inflationTileTip = (spread: number, raise: number | null) =>
  `Your inflation rate, varied in each trial (±${formatPercent(spread, 2)} standard deviation a year). Each year of a trial draws its own inflation, carried through prices, Social Security, tax brackets and today's dollars. A raise strategy grows spending by your ${RAISE_WORDS.spending} in place of inflation, moved by each year's draw so the gap holds. Your ${RAISE_WORDS.spending}: ${spendingRaiseText(raise)}. Your Retirement budget grows by it under every strategy. Other strategies' spending grows by inflation (Spending Decline less its decline) or re-sizes from the balance. A guardrail strategy like "Forgo Inflation After Loss" can skip that year's raise after a bad market year.`;

/** What Yearly Stability measures each year: the spending delivered. */
export const STABILITY_CHART_SUBTITLE = "Spending as % of Retirement budget";

/** The stability floor in points of 100, as the chart's axis counts. */
export const STABILITY_FLOOR_POINTS =
  SIMULATION_SPENDING_STABILITY_THRESHOLD * 100;

/** The Lifetime Stability card's tips, also the Strategy Guide's closing box: the bar, then
 *  what the ring measures. */
export const LIFETIME_STABILITY_TIPS = [
  `% of simulated futures where NO retirement year fell below ${STABILITY_FLOOR} of your Retirement budget — a much stricter bar than "how does a typical year look," since it only takes one bad year, in one simulated future, to fail. See the Yearly Stability chart for each year.`,
  `"vs budget": the spending each year delivered against your Retirement budget, which grows by your ${RAISE_WORDS.spending}, else inflation. Measures whether your needs are met.`,
  `Fixed spends your Retirement budget, so a year falls short only when the money you can draw runs out. Forgo, Guardrails and Spending Decline can spend less than it by design. Balance-based strategies (Required Withdrawal from the age those begin, Constant %, Endowment, Vanguard, VPW) follow the balance. For them, "vs budget" shows how often every year reaches ${STABILITY_FLOOR} of your Retirement budget.`,
] as const;

/** The strategy comparison's and analysis's own run: its fixed trials, apart from the Trials
 *  setting, in the saved Tax Mode. */
export const comparisonRunWords = (taxMode: SimulationTaxMode) =>
  `${DEFAULT_SIMULATION.comparisonTrials} trials each, ${SIMULATION_RUN_SETTINGS_LABELS.taxModes[taxMode]} ${SIMULATION_RUN_FIELD_NAMES.taxMode}`;

/** The strategy comparison's stability column's help. */
export const STABILITY_TIP = `% of scenarios where the spending each year delivered never drops below ${STABILITY_FLOOR} of your Retirement budget, which grows by your ${RAISE_WORDS.spending}, else inflation. Measures whether your needs are met.`;
