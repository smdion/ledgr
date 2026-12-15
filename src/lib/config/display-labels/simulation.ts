// The Simulation panel's rows, apart from the display-labels index so the pages without the
// panel don't bundle them.
import type { DollarBasis } from "@/lib/config/enum-values";
import type { SimulationPresetKey } from "@/lib/constants";
import type { GrowthChoice } from "@/lib/constants/growth-choice";
import { formatPercent } from "@/lib/utils/percent";
import {
  FIXED_RETURN_PLAN,
  GROWTH_RATE_TODAY,
  growthRateToday,
  SIMULATION_PRESET_LABELS,
  THE_FIXED_RETURN_PLAN,
} from "./retirement-projection";
import { SIMULATION_BANDS } from "./simulation-runs";

/** The band the anchor-rate and first-year withdrawal ranges span. */
const MIDDLE_HALF = SIMULATION_BANDS["p25-p75"].name;

/** The panel's inflation row. */
export const YOUR_INFLATION_ROW = {
  label: `Your Inflation (${FIXED_RETURN_PLAN}, and the Simulation's centre)`,
  tip: `Your yearly inflation rate: ${THE_FIXED_RETURN_PLAN} grows by it every year, and each Simulation trial varies around it. Typical: the Fed targets 2%; the US average has been about 3%.`,
} as const;

/** The panel's Outcome Distribution: its title names the page's dollar basis; the withdrawal
 *  range is always today's dollars, whatever the dollar switch says. */
export const OUTCOME_DISTRIBUTION = {
  title: (basis: DollarBasis) =>
    `Outcome Distribution (${basis === "real" ? "today's $" : "nominal $"})`,
  withdrawalRow: {
    label: `First retirement year's withdrawal (${MIDDLE_HALF.toLowerCase()}, today's $)`,
    tip: "The first year that spends, before tax. Under strategies that start from your budget, every run starts from your budget.",
  },
} as const;

/** The growth rate today row: the blended rate, and the rate a typical run compounds at (rates
 *  are fractions). */
export const blendedReturnRow = (run: {
  blendedMedianRate: number;
  growth: GrowthChoice;
}) => ({
  label: GROWTH_RATE_TODAY.label,
  tip: `${GROWTH_RATE_TODAY.means} At today's mix a typical run compounds at about ${formatPercent(run.blendedMedianRate, 1)} a year. Typical range of the average: 5-10% (bonds-heavy to equity-heavy).${run.growth === "table" ? " Centred on your return table, so a typical run compounds at its rate, as the fixed-return plan does. Every asset class moves by the same amount, which changes with age." : ""}`,
});

/** The Simulation card's return tile: the caption under the figure and the tip's two ends around
 *  the mix lines. */
export const BLENDED_RETURN_TILE = {
  caption: growthRateToday(),
  tipHead: `${GROWTH_RATE_TODAY.means} Today's mix:`,
  tipTail:
    "Same for every trial and every withdrawal strategy: strategies decide how much gets spent, not how the portfolio itself performs.",
} as const;

/** The note under the toolbar's Returns pills: what they set, and what runs on the table
 *  whatever they say. The glide-path check reads no returns. */
export const RETURNS_PILLS_NOTE = `These choices set the Simulation and the strategy comparison. The fixed-return plan always runs on your return table. Coast FIRE always runs the ${SIMULATION_PRESET_LABELS.default} preset, centred on your table. The glide-path check reads no returns.`;

/** The glide path picks, by stored key (`default` is Moderate). */
export const GLIDE_PATH_LABELS: Record<SimulationPresetKey, string> = {
  aggressive: "Aggressive",
  default: "Moderate",
  conservative: "Conservative",
  custom: "Custom",
};

/** What a profile grows at, by stored choice. */
export const GROWTH_CHOICE_LABELS: Record<GrowthChoice, string> = {
  table: "Fixed rates",
  mix: "From your glide path",
};

/** Under Guardrails "Initial Withdrawal Rate" shows the range the runs anchored on (rates are
 *  fractions), in place of the setting no strategy reads. */
export const anchorRateRow = (range: { p25: number; p75: number }) => ({
  value: `${formatPercent(range.p25, 1)} – ${formatPercent(range.p75, 1)}`,
  tip: `The rate the guardrails anchor on, across the ${MIDDLE_HALF.toLowerCase()}: the first year's spending less Social Security, over each run's balance when retirement starts. Runs differ because their balances differ. It is not the Withdrawal Rate setting, which no strategy reads.`,
});
