/**
 * Projection Health's stress rows: the plan's own growth rates moved down or up by the same
 * number of points at every age, with everything else (inflation, pay, withdrawals) the plan's.
 */

import { formatPercent } from "@/lib/utils/format";
import {
  ROSY_REAL_SALARY_GROWTH_ABOVE,
  STRESS_GROWTH_SHIFT,
} from "@/lib/config/rosy-assumptions";
import { budgetBuyingPower } from "@/lib/pure/retirement/budget-buying-power";
import type { GrowingPay } from "@/lib/pure/retirement/growing-pay";
import {
  STRESS_SCENARIO_DESCRIPTIONS,
  STRESS_SCENARIO_LABELS,
} from "@/lib/config/display-labels/retirement-projection";
import type {
  GrowthAboveShipped,
  ReturnBand,
} from "@/lib/pure/simulation/return-rate-breakpoints";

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

/** The plan's growth rates (the rows the plan runs on) moved by `shift` at every age. */
export function shiftGrowthRates<Band extends { rate: number }>(
  bands: readonly Band[],
  shift: number,
): Band[] {
  return bands.map((band) => ({ ...band, rate: band.rate + shift }));
}

/**
 * Flags "rosy" assumptions so the UI can nudge toward the Weak markets row. The growth rate is
 * judged against the shipped rate at the same age, and inflation against a fixed 2.5%: nominal
 * yearly rates. Salary growth's `userValue` and `threshold` are yearly rates after inflation.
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

/** A stress row's growth range: the table's lowest and highest rate moved by its shift. */
export function shiftedRange(
  range: { low: number; high: number },
  shift: number,
): { low: number; high: number } {
  const rates = shiftGrowthRates(
    [{ rate: range.low }, { rate: range.high }],
    shift,
  ).map((band) => band.rate);
  return { low: Math.min(...rates), high: Math.max(...rates) };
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
      `Ledgr's default growth rates, uses at that age. See the ` +
      `${STRESS_SCENARIO_LABELS.weak} row to see how the projection holds ` +
      `up if growth is lower.`,
  };
}

/** The salary growth flag: each raise above the line after the inflation the projection runs,
 *  compared at the stored rates' 6 decimals. Its `userValue` is the highest. */
function rosySalaryGrowth(
  raises: readonly GrowingPay[],
  inflation: number,
): RosyAssumptionFlag | null {
  const fast = raises
    .map((raise) => ({
      ...raise,
      real: budgetBuyingPower(raise.rate, inflation, 1) - 1,
    }))
    .filter(
      ({ real }) => Number(real.toFixed(6)) > ROSY_REAL_SALARY_GROWTH_ABOVE,
    );
  if (fast.length === 0) return null;
  const compared = fast.map(
    ({ name, rate, real }) =>
      `${name === null ? "Your" : `${name}'s`} salary growth of ` +
      `${formatPercent(rate, 2)} a year is ${formatPercent(real, 2)} a year ` +
      `after the plan's ${formatPercent(inflation, 2)} inflation.`,
  );
  return {
    field: "salaryGrowthRate",
    userValue: Math.max(...fast.map(({ real }) => real)),
    threshold: ROSY_REAL_SALARY_GROWTH_ABOVE,
    message:
      `${compared.join(" ")} Ledgr flags salary growth above ` +
      `${formatPercent(ROSY_REAL_SALARY_GROWTH_ABOVE)} a year after ` +
      `inflation. Career growth slows after early career and can stall ` +
      `during recessions. Consider a lower salary growth assumption.`,
  };
}

/** Each assumption is judged on its own: a missing one (null, or no raise) raises no flag of its
 *  own. Salary growth needs the plan's inflation to be judged. */
export function detectRosyAssumptions(
  growthAboveShipped: GrowthAboveShipped | null,
  inflationRate: number | null,
  raises: readonly GrowingPay[],
): RosyAssumptionFlag[] {
  const flags: RosyAssumptionFlag[] = [];

  if (growthAboveShipped) flags.push(rosyGrowth(growthAboveShipped));

  if (inflationRate !== null && inflationRate < 0.025) {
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

  const salaryFlag =
    inflationRate === null ? null : rosySalaryGrowth(raises, inflationRate);
  if (salaryFlag) flags.push(salaryFlag);

  return flags;
}
