/** The rates a profile's Simulation runs centre on (return-centre.ts), and the line past years'
 *  return ranges centre on. */
import type { PlanYears } from "@/lib/pure/household/household-timeline";
import {
  growsAtOwnRates,
  ownRateLine,
  ratesOnLine,
  type GrowthModel,
} from "./growth-model";

/** The rates a run's draws centre on for its plan, from today's age, under a choice with rates of its
 *  own; undefined under a mix, whose draws already swing around the plan's rates. */
export const centreRatesFor = (model: GrowthModel) => (plan: PlanYears) =>
  growsAtOwnRates(model.growthChoice)
    ? ratesOnLine(ownRateLine(model, plan.currentAge), plan)
    : undefined;

/** The line past years' return ranges centre on, as every range is today's assumptions: Money Guy's
 *  rates for a plan that starts today, or the typed ones, each from its age; undefined under a mix. */
export function pastYearRates(model: GrowthModel, currentAge: number) {
  if (!growsAtOwnRates(model.growthChoice)) return undefined;
  return ownRateLine(model, currentAge).map((r) => ({
    label: `Age ${r.age}`,
    rate: r.rate,
  }));
}
