// The Retirement page's line on why the Fixed-return plan and the Simulation differ. The server
// words it, so the page doesn't bundle these sentences.
import type {
  GrowthRateSource,
  SimulationGrowth,
} from "@/lib/constants/growth-choice";
import { formatPercent } from "@/lib/utils/percent";
import { MONEY_GUY_BASED_RATES } from "./glide-path-names";
import { FIXED_RETURN_PLAN } from "./retirement-projection";

/** The least gap the line is shown for, in tenths of a point: half a point. */
const LEAST_GAP_TENTHS = 5;

const tenths = (rate: number) => Math.round(rate * 1000);
const percent = (rate: number) => formatPercent(tenths(rate) / 1000, 1);

const FIXED_RATES: Record<GrowthRateSource, string> = {
  table: "your growth rates",
  rule: MONEY_GUY_BASED_RATES,
};

/** Whose returns a run on the mix draws from, by today's asset classes. */
const mixReturns = (classes: { published: boolean; own: boolean }) => {
  if (!classes.own) return "from market history";
  return classes.published
    ? "from market history and your own asset class figures"
    : "from your own asset class figures";
};

/** The line, or null when today's two rates, as shown, are under half a point apart. Rates are
 *  fractions: the Fixed-return plan's, and the one a typical Simulation run compounds at. */
export function whyResultsDiffer({
  fixed,
  simulated,
  classes,
}: {
  fixed: { rate: number; source: GrowthRateSource };
  simulated: { rate: number; growth: SimulationGrowth };
  classes: { published: boolean; own: boolean };
}): string | null {
  const gap = Math.abs(tenths(fixed.rate) - tenths(simulated.rate));
  if (gap < LEAST_GAP_TENTHS) return null;
  const from =
    simulated.growth === "mix"
      ? mixReturns(classes)
      : `on ${FIXED_RATES[simulated.growth]}`;
  return `The ${FIXED_RETURN_PLAN} grows at ${FIXED_RATES[fixed.source]}, about ${percent(fixed.rate)} a year. A typical Simulation run grows at about ${percent(simulated.rate)}, ${from}. Both include inflation.`;
}
