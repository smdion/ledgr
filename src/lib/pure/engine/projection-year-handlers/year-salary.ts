/** Each job's yearly pay as raises grow it, and each salary change, before the months each job is
 *  held are counted (at-work.ts `payInYear`): pre-year setup's pay reads it. */
import type { PayTrack } from "../types/year-pay";
import { earnersOf } from "./at-work";
import type { ProjectionContext } from "./types";

type SalaryContext = Pick<
  ProjectionContext,
  | "input"
  | "jobs"
  | "salaryGrowthRate"
  | "inflation"
  | "salaryOverrideMap"
  | "perPersonSalaryOverrides"
  | "hasPerPersonSalary"
>;

/** The run's pay before year 0. */
export const startingPay = (
  ctx: Pick<ProjectionContext, "jobs">,
): PayTrack => ({
  byJob: ctx.jobs.map((job) => job.pay),
  typed: new Map(),
});

/** A paid year's pay from the year before's: each earner's salary change for the year, else, after
 *  year 0, their own raise (the household's for a person not listed; a cut too), floored at $0 and
 *  held to the Salary Cap, an amount in today's dollars that rises with the run's inflation. With no
 *  raise typed, pay follows the year's inflation, as the working budget does. */
export function projectPay(
  ctx: SalaryContext,
  prior: PayTrack,
  year: number,
  yearIndex: number,
): PayTrack {
  const { input, salaryGrowthRate } = ctx;
  const byJob = [...prior.byJob];
  const typed = new Map(prior.typed);
  for (const { id, places } of earnersOf(ctx)) {
    const own = id === null ? undefined : input.salaryGrowthRateByPerson?.[id];
    const typedRate = own === undefined ? salaryGrowthRate : own;
    const rate = typedRate ?? ctx.inflation.rate(yearIndex);
    const raised = (pay: number) => {
      if (yearIndex === 0 || rate === 0) return pay;
      const grown = Math.max(0, pay * (1 + rate));
      return input.salaryCap !== null
        ? Math.min(grown, input.salaryCap * ctx.inflation.growth(yearIndex))
        : grown;
    };
    for (const i of places) byJob[i] = raised(byJob[i]!);
    const change =
      id === null
        ? ctx.salaryOverrideMap.get(year)
        : ctx.perPersonSalaryOverrides.get(year)?.get(id);
    const before = typed.get(id);
    if (change !== undefined) typed.set(id, Math.max(0, change));
    else if (before !== undefined) typed.set(id, raised(before));
  }
  return { byJob, typed };
}
