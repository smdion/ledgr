/**
 * Projection Health's stress rows: the plan's own growth rates moved down or up by the same
 * number of points at every age, with everything else (inflation, pay, withdrawals) the plan's.
 */

import { formatPercent } from "@/lib/utils/format";
import {
  ROSY_REAL_RETURN_ABOVE,
  STRESS_GROWTH_SHIFT,
} from "@/lib/config/rosy-assumptions";
import {
  STRESS_SCENARIO_DESCRIPTIONS,
  STRESS_SCENARIO_LABELS,
} from "@/lib/config/display-labels";
import { clampInflationRate } from "@/lib/pure/simulation/inflation-rate";

type StressScenarioKey = keyof typeof STRESS_SCENARIO_LABELS;

interface StressScenario {
  key: StressScenarioKey;
  /** Human-readable label for the UI. */
  label: string;
  /** One-line description of the scenario for the UI. */
  description: string;
  /** Added to every growth rate of the plan (0.02 = 2 points). */
  growthShift: number;
}

/** The stress rows in display order: weak markets, then strong markets. */
export function getStressTestScenarios(): StressScenario[] {
  return [
    {
      key: "weak",
      label: STRESS_SCENARIO_LABELS.weak,
      description: STRESS_SCENARIO_DESCRIPTIONS.weak,
      growthShift: -STRESS_GROWTH_SHIFT,
    },
    {
      key: "strong",
      label: STRESS_SCENARIO_LABELS.strong,
      description: STRESS_SCENARIO_DESCRIPTIONS.strong,
      growthShift: STRESS_GROWTH_SHIFT,
    },
  ];
}

/** One band of the plan's return table: its nominal yearly return from this age on. */
interface ReturnBand {
  age: number;
  rate: number;
}

/** The plan's growth rates (the rows the plan runs on) moved by `shift` at every age. */
export function shiftGrowthRates<Band extends { rate: number }>(
  bands: readonly Band[],
  shift: number,
): Band[] {
  return bands.map((band) => ({ ...band, rate: band.rate + shift }));
}

/**
 * Flags "rosy" assumptions against historical norms so the UI can nudge toward the Weak markets
 * row. The return is judged after the plan's inflation, so its `userValue` and
 * `threshold` are real rates; inflation below 2.5% and salary growth above 4% are nominal.
 */
export interface RosyAssumptionFlag {
  field: "returnRate" | "inflationRate" | "salaryGrowthRate";
  userValue: number;
  threshold: number;
  message: string;
}

/** The lowest and highest nominal returns of the return table; null when it has no band. */
export function returnTableRange(
  returnRates: readonly ReturnBand[],
): { low: number; high: number } | null {
  if (returnRates.length === 0) return null;
  const rates = returnRates.map((band) => band.rate);
  return { low: Math.min(...rates), high: Math.max(...rates) };
}

/** The return-table band with the highest return after inflation, when it is above the line. */
function rosyReturn(
  returnRates: readonly ReturnBand[],
  inflation: number,
): RosyAssumptionFlag | null {
  const top = returnRates.reduce<ReturnBand | null>(
    (best, band) => (best === null || band.rate > best.rate ? band : best),
    null,
  );
  if (top === null) return null;
  const real = (1 + top.rate) / (1 + inflation) - 1;
  if (real <= ROSY_REAL_RETURN_ABOVE) return null;
  const line = formatPercent(ROSY_REAL_RETURN_ABOVE, 1);
  return {
    field: "returnRate",
    userValue: real,
    threshold: ROSY_REAL_RETURN_ABOVE,
    message:
      `Your return table assumes ${formatPercent(top.rate, 1)} a year in ` +
      `its band from age ${top.age}, about ${formatPercent(real, 1)} after ` +
      `the plan's ${formatPercent(inflation, 1)} inflation: above ${line}. ` +
      `Since 1928, US stocks have returned about 7% a year after inflation, ` +
      `and a mix with bonds less. More than ${line} after inflation, held ` +
      `for years, assumes a portfolio that is mostly stocks. The Simulation ` +
      `is centred on this table by default, so its success rate rests on it ` +
      `too. See the ${STRESS_SCENARIO_LABELS.weak} row to see how the ` +
      `projection holds up if growth is lower.`,
  };
}

export function detectRosyAssumptions(
  returnRates: readonly ReturnBand[],
  inflationRate: number,
  salaryGrowthRate: number,
): RosyAssumptionFlag[] {
  const flags: RosyAssumptionFlag[] = [];

  const returnFlag = rosyReturn(returnRates, clampInflationRate(inflationRate));
  if (returnFlag) flags.push(returnFlag);

  if (inflationRate < 0.025) {
    flags.push({
      field: "inflationRate",
      userValue: inflationRate,
      threshold: 0.025,
      message:
        `Your inflation assumption (${formatPercent(inflationRate, 1)}) is ` +
        `below the long-run US historical average (~3%). The 1970s saw ` +
        `9–14%; 2021–2023 saw 6–9%. Consider a higher inflation ` +
        `assumption to see the downside.`,
    });
  }

  if (salaryGrowthRate > 0.04) {
    flags.push({
      field: "salaryGrowthRate",
      userValue: salaryGrowthRate,
      threshold: 0.04,
      message:
        `Your assumed salary growth rate (${formatPercent(salaryGrowthRate, 1)}) ` +
        `is above 4% per year. Career growth slows after early career and ` +
        `can stall during recessions. Consider a lower salary growth ` +
        `assumption.`,
    });
  }

  return flags;
}
