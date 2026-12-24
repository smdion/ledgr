/** The rates a profile's Simulation runs centre on (return-centre.ts), and the line past years'
 *  return ranges centre on. */
import type { PlanYears } from "@/lib/pure/household/household-timeline";
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import { ruleLine } from "@/lib/pure/simulation/growth-rule";
import {
  planGrowthRates,
  ratesOnLine,
  shippedRateLine,
  simulationGrowth,
  type GrowthModel,
} from "./growth-model";

/** The rates a run's draws centre on for its plan, from today's age; undefined when the mix's
 *  own returns stand. A what-if that moves the plan's ages passes its own plan. */
export const centreRatesFor = (model: GrowthModel) => (plan: PlanYears) => {
  const growth = simulationGrowth(model);
  if (growth === "mix") return undefined;
  return growth === "rule"
    ? ratesOnLine(shippedRateLine(model, plan), plan)
    : planGrowthRates(model, plan);
};

/** The line past years' return ranges centre on, from age 0: a pick's own line only. Every other
 *  pick's range stays on its mix's own returns, whatever the switch says. The line slides to the
 *  plan's retirement age. */
export function pastYearRates(model: GrowthModel, retirementAge: number) {
  if (GLIDE_PATH_PICKS[model.glidePath].growsAt !== "rule") return undefined;
  return ruleLine(model.rule, retirementAge).map((r) => ({
    label: `Age ${r.age}`,
    rate: r.rate,
  }));
}
