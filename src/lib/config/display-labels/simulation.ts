// The Simulation panel's rows, apart from the display-labels index so the pages without the
// panel don't bundle them.
import type { DollarBasis } from "@/lib/config/enum-values";
import type { GrowthChoice } from "@/lib/constants/growth-choice";
import { formatPercent } from "@/lib/utils/percent";
import type { SimulationPresetKey } from "@/lib/constants";
import type { SystemGlidePath } from "@/lib/config/growth-model.schema";
import {
  FIXED_RETURN_PLAN,
  SIMULATION_PRESET_LABELS,
  THE_FIXED_RETURN_PLAN,
} from "./retirement-projection";
import { SIMULATION_BANDS } from "./simulation-runs";

/** Why "Your rate" and the Simulation's return differ, said once in the Simulation panel. */
export const YOUR_RATE_NOTE =
  "Your rate is the return-rate table by age. The Simulation draws each year's return from your investment mix, so its median can differ.";

/** The blended growth rate the Simulation card, its Assumptions row and sentence, and the chat's
 *  plan settings show: today's, at the current age, not a rate for the whole plan. */
export const GROWTH_RATE_TODAY = {
  label: "Growth rate today",
  means:
    "Today's growth rate, not a rate for the whole plan. It is the average yearly growth of the mix at your current age. The asset classes' returns are weighted by the glide path, and moved to your return table's level when the Simulation is centred on it. It changes as the glide path shifts with age. A typical run compounds below it, because yearly swings cost growth.",
} as const;
/** The same label inside a sentence or under a figure. */
export const growthRateToday = () => GROWTH_RATE_TODAY.label.toLowerCase();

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

/** What the Simulation runs on, one way for every glide path: a glide path is only a mix, so no
 *  stored text describes it. Which class figures apply is the "Your figures" badge's to say. */
export const glidePathDescription = (label: string) =>
  `${label} glide path: a mix of asset classes by age.`;

/** What a profile grows at, by stored choice. */
export const GROWTH_CHOICE_LABELS: Record<GrowthChoice, string> = {
  table: "Fixed rates",
  mix: "From your glide path",
};

/** The Profile settings band's Growth chip: the growth choice with the glide path, today's rate,
 *  its tip and the link to Custom's rows. */
export const GROWTH_CHIP_LABELS = {
  glidePath: "Glide path",
  growth: "Growth",
  swings: "swings:",
  noRateNow: "no growth rate at your age",
  rateNow: (rate: number) => `${formatPercent(rate, 1)} now`,
  tip: "With Fixed rates, your growth rate table sets the growth, and the glide path's mix sets only how much the Simulation's yearly returns swing. From your glide path, its mix sets both.",
  editCustom: "Edit Custom glide path",
} as const;

/** On Fixed rates a system glide path sets only how big the Simulation's swings are. Custom has
 *  no size word. */
export const SWING_SIZE_LABELS = {
  aggressive: "Large",
  default: "Medium",
  conservative: "Small",
} as const satisfies Record<SystemGlidePath["key"], string>;

/** A glide path's name on Fixed rates, in the Growth chip and its picker. */
export const SWING_PICK_LABELS = {
  aggressive: `${SWING_SIZE_LABELS.aggressive} (${SIMULATION_PRESET_LABELS.aggressive} mix)`,
  default: `${SWING_SIZE_LABELS.default} (${SIMULATION_PRESET_LABELS.default} mix)`,
  conservative: `${SWING_SIZE_LABELS.conservative} (${SIMULATION_PRESET_LABELS.conservative} mix)`,
  custom: `${SIMULATION_PRESET_LABELS.custom} mix`,
} as const satisfies Record<SimulationPresetKey, string>;

/** The Growth chip's read-only text, e.g. "Fixed rates · 8.1% now · swings: Small (Fewer stocks
 *  mix)" or "More stocks glide path · 8.0% now". */
export const growthChipText = (
  growth: GrowthChoice,
  glidePath: SimulationPresetKey,
  rateText: string,
) =>
  growth === "table"
    ? `${GROWTH_CHOICE_LABELS.table} · ${rateText} · ${GROWTH_CHIP_LABELS.swings} ${SWING_PICK_LABELS[glidePath]}`
    : `${SIMULATION_PRESET_LABELS[glidePath]} glide path · ${rateText}`;

/** Under Guardrails "Initial Withdrawal Rate" shows the range the runs anchored on (rates are
 *  fractions), in place of the setting no strategy reads. */
export const anchorRateRow = (range: { p25: number; p75: number }) => ({
  value: `${formatPercent(range.p25, 1)} – ${formatPercent(range.p75, 1)}`,
  tip: `The rate the guardrails anchor on, across the ${MIDDLE_HALF.toLowerCase()}: the first year's spending less Social Security, over each run's balance when retirement starts. Runs differ because their balances differ. It is not the Withdrawal Rate setting, which no strategy reads.`,
});
