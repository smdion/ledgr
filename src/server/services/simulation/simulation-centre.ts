/** The rates a profile's Simulation runs centre on (return-centre.ts), for every kind of run. */
import type { PlanYears } from "@/lib/pure/household/household-timeline";
import { planGrowthRates, type GrowthModel } from "./growth-model";

/** The rates a run's draws centre on for its plan, from today's age; undefined when the mix's
 *  own returns stand. A what-if that moves the plan's ages passes its own plan. */
export const centreRatesFor = (model: GrowthModel) => (plan: PlanYears) =>
  model.centreOnRateTable ? planGrowthRates(model, plan) : undefined;
