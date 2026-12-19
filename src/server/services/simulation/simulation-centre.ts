/** What a profile's Simulation grows at and the rates its runs centre on (return-centre.ts), for
 *  every kind of run and every label. */
import type { PlanYears } from "@/lib/pure/household/household-timeline";
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import type { SimulationGrowth } from "@/lib/constants/growth-choice";
import { ruleLine } from "@/lib/pure/simulation/growth-rule";
import { ASSUMED_RETIREMENT_AGE } from "@/lib/pure/simulation/published-mix";
import {
  growthRateSource,
  planGrowthRates,
  ratesOnLine,
  shippedRateLine,
  type GrowthModel,
} from "./growth-model";

/** What a typical run grows at: the pick's own line, else the fixed rates while the household's
 *  switch is on, else the mix's own returns. */
export const simulationGrowth = (model: GrowthModel): SimulationGrowth => {
  if (GLIDE_PATH_PICKS[model.glidePath].growsAt === "rule") return "rule";
  return model.centreOnRateTable ? growthRateSource(model) : "mix";
};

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
 *  pick's range stays on its mix's own returns, whatever the switch says. With no plan the line
 *  slides to the age its mix assumes. */
export function pastYearRates(model: GrowthModel) {
  if (GLIDE_PATH_PICKS[model.glidePath].growsAt !== "rule") return undefined;
  const retirementAge = model.retirementAge ?? ASSUMED_RETIREMENT_AGE;
  return ruleLine(model.rule, retirementAge).map((r) => ({
    label: `Age ${r.age}`,
    rate: r.rate,
  }));
}
