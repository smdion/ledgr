/** What the plan's first year saves over its whole year, whatever part of it is left on the as-of
 *  day. Read once beside a run, never in the year loop. */
import { MONTHS_PER_YEAR } from "../../constants";
import { parseLocalDateOnly } from "../../utils/date";
import { roundToCents, sumBy } from "../../utils/math";
import { planMonthsLeft } from "../household/household-timeline";
import { asConfigured } from "./contribution-projection";
import {
  type PayInput,
  payRulesOf,
  runsInto,
} from "./projection-year-handlers/at-work";
import { isWorkingYear } from "./projection-year-handlers/year-phase";
import type { ProjectionInput } from "./types/projection-result";

type PlanYearInput = PayInput &
  Pick<ProjectionInput, "gapYearStopSaving"> &
  Required<
    Pick<ProjectionInput, "contributionSpecs" | "baseYearEmployerMatch">
  >;

/** The first year's saving: `yearly`, a whole year at today's setup, employer money and money over
 *  a limit included; `until`, the share of the year it runs (below 1: retirement in the year). */
type PlanYearSaving = { yearly: number; until: number };

/** The saving of the plan's first year; null when it's retired. Someone not at work `today` (a job
 *  that starts later, or already retired) saves none. A job held today that ends later this year
 *  counts whole: readers count to the as-of day, when it still runs. */
export function planYearSaving(
  input: PlanYearInput,
  today: Date,
): PlanYearSaving | null {
  const year = input.asOfDate.getFullYear();
  const working = isWorkingYear(input, year);
  // The retirement year's earners still to stop; one stopping this month can have 0 months left.
  const months = working ? undefined : input.retirementYearWorkMonths;
  if (!working && !months) return null;
  const left = planMonthsLeft(input.asOfDate);
  const until = months
    ? 1 - (left - Math.max(...Object.values(months))) / MONTHS_PER_YEAR
    : 1;

  const { jobs } = payRulesOf(input);
  const earners = [...new Set(jobs.flatMap((job) => job.personId ?? []))];
  const retired = earners.filter((id) =>
    jobs.every((job) => job.personId !== id || !runsInto(input, job, year)),
  );
  const notStarted = (id: number) =>
    jobs
      .filter((job) => job.personId === id)
      .every((job) => parseLocalDateOnly(job.startDate) > today);
  const away = new Set([
    ...retired,
    ...earners.filter((id) => notStarted(id) || (months && !(id in months))),
  ]);
  const nobodyAtWork = away.size > 0 && away.size === earners.length;
  if (nobodyAtWork || (retired.length > 0 && input.gapYearStopSaving))
    return { yearly: 0, until };

  const specs = input.contributionSpecs.filter(
    (s) => s.personId == null || !away.has(s.personId),
  );
  const match = input.baseYearEmployerMatch;
  // As year 0 reads them: the paycheck's match, or with someone away the others' shares of it.
  const employer =
    away.size === 0
      ? sumBy(Object.values(match), (m) => m)
      : sumBy(specs, (s) =>
          s.employerShare ? s.employerShare * match[s.category] : 0,
        );
  const employee = sumBy(specs, (s) => asConfigured(s).baseAnnual);
  return { yearly: roundToCents(employee + employer), until };
}
