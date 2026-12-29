/** The rates a profile's Simulation runs centre on (return-centre.ts), and the line past years'
 *  return ranges centre on. */
import {
  planWithdrawalsStartAge,
  type PlanYears,
} from "@/lib/pure/household/household-timeline";
import {
  growsAtOwnRates,
  ownRateLine,
  ratesOnLine,
  type GrowthModel,
} from "./growth-model";

/** The rates a run's draws centre on for its plan, from today's age, under a choice with rates of its
 *  own; undefined under a mix, whose draws already swing around the plan's rates. A what-if that moves
 *  the plan's ages passes its own plan. */
export const centreRatesFor = (model: GrowthModel) => (plan: PlanYears) =>
  growsAtOwnRates(model.growthChoice)
    ? ratesOnLine(ownRateLine(planWithdrawalsStartAge(plan)), plan)
    : undefined;

/** The line past years' return ranges centre on, from age 0; undefined under a mix. The line slides
 *  to the plan's retirement age. */
export function pastYearRates(model: GrowthModel, retirementAge: number) {
  if (!growsAtOwnRates(model.growthChoice)) return undefined;
  return ownRateLine(retirementAge).map((r) => ({
    label: `Age ${r.age}`,
    rate: r.rate,
  }));
}
