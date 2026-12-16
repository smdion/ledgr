/**
 * Projection Health's stress rows: the plan's own growth rates moved down or up by the same
 * number of points at every age, with everything else (inflation, pay, withdrawals) the plan's.
 */

import { formatPercent } from "@/lib/utils/format";
import { STRESS_GROWTH_SHIFT } from "@/lib/config/rosy-assumptions";
import {
  STRESS_SCENARIO_DESCRIPTIONS,
  STRESS_SCENARIO_LABELS,
} from "@/lib/config/display-labels";
import { returnRateAtAge } from "@/lib/pure/simulation/return-rate-breakpoints";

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
 * Flags "rosy" assumptions so the UI can nudge toward the Weak markets row. The growth rate is
 * judged against the shipped rate at the same age; inflation below 2.5% and salary growth above
 * 4% against fixed lines. Every `userValue` and `threshold` is a nominal yearly rate.
 */
export interface RosyAssumptionFlag {
  field: "returnRate" | "inflationRate" | "salaryGrowthRate";
  userValue: number;
  threshold: number;
  message: string;
}

/** The first plan age where the fixed growth rate is above the shipped rate at that age, and
 *  who publishes the shipped rates. */
export interface GrowthAboveShipped {
  age: number;
  rate: number;
  shipped: number;
  sourceName: string;
}

/** The lowest and highest nominal returns of the return table; null when it has no band. */
export function returnTableRange(
  returnRates: readonly ReturnBand[],
): { low: number; high: number } | null {
  if (returnRates.length === 0) return null;
  const rates = returnRates.map((band) => band.rate);
  return { low: Math.min(...rates), high: Math.max(...rates) };
}

/** A rate at the table's precision (decimal(8,6)), so a row equal to the shipped one is equal. */
const atTablePrecision = (rate: number) => Number(rate.toFixed(6));

/** The first age from `fromAge` to `toAge` where the table's rate in effect is above the shipped
 *  rate in effect, with both rates; null when no age is. */
export function firstAgeAboveShipped(
  table: readonly ReturnBand[],
  shipped: readonly ReturnBand[],
  fromAge: number,
  toAge: number,
): Omit<GrowthAboveShipped, "sourceName"> | null {
  const pairs = (bands: readonly ReturnBand[]) =>
    bands.map((b) => [b.age, b.rate] as const);
  const own = pairs(table);
  const line = pairs(shipped);
  for (let age = fromAge; age <= toAge; age++) {
    const rate = returnRateAtAge(own, age);
    const shippedRate = returnRateAtAge(line, age);
    if (
      rate !== null &&
      shippedRate !== null &&
      atTablePrecision(rate) > atTablePrecision(shippedRate)
    )
      return { age, rate, shipped: shippedRate };
  }
  return null;
}

/** The growth rate flag: the plan's fixed rate above the shipped rate at an age. */
function rosyGrowth(above: GrowthAboveShipped): RosyAssumptionFlag {
  return {
    field: "returnRate",
    userValue: above.rate,
    threshold: above.shipped,
    message:
      `The plan's fixed growth rate at age ${above.age} is ` +
      `${formatPercent(above.rate, 1)} a year. That is above the ` +
      `${formatPercent(above.shipped, 1)} that ${above.sourceName}, ` +
      `Ledgr's shipped growth rates, uses at that age. See the ` +
      `${STRESS_SCENARIO_LABELS.weak} row to see how the projection holds ` +
      `up if growth is lower.`,
  };
}

export function detectRosyAssumptions(
  growthAboveShipped: GrowthAboveShipped | null,
  inflationRate: number,
  salaryGrowthRate: number,
): RosyAssumptionFlag[] {
  const flags: RosyAssumptionFlag[] = [];

  if (growthAboveShipped) flags.push(rosyGrowth(growthAboveShipped));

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
