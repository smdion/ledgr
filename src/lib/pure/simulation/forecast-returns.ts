/** What a Simulation trial expects of its later years: their returns aren't known yet. */
import { planEndAge } from "@/lib/pure/household/household-timeline";
import { clampInflationRate } from "./inflation-rate";
import type { TrialSetup } from "./monte-carlo.types";
import { interpolateAllocations, portfolioMedianRate } from "./random";
import { trialYearReturns } from "./return-centre";
import { returnRatesByAge } from "./return-rate-breakpoints";

/** The rate a typical trial compounds at, by age: the mix's median at the plan's own inflation,
 *  scaled and clamped as a draw is. A centred run's is the line it is centred on. */
export function forecastReturnsOf(setup: TrialSetup): Map<number, number> {
  const { currentAge, inflationRate } = setup.engineInput;
  const years = planEndAge(setup.engineInput) - currentAge + 1;
  const medians = Array.from({ length: years }, (_, yearIndex) =>
    portfolioMedianRate(
      setup.assetClasses,
      setup.correlationMatrix,
      interpolateAllocations(setup.glidePath, currentAge + yearIndex),
    ),
  );
  const inflation = clampInflationRate(inflationRate);
  return returnRatesByAge(trialYearReturns(setup, medians, () => inflation));
}
