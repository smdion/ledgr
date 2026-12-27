/** What the plan's first year saves over its whole year, whatever part of it is left on the as-of
 *  day. Read once beside a run, never in the year loop. */
import { MONTHS_PER_YEAR } from "../../constants";
import { roundToCents, sumBy } from "../../utils/math";
import { planMonthsLeft } from "../household/household-timeline";
import { asConfigured } from "./contribution-projection";
import { workingYearsOf } from "./projection-year-handlers/at-work";
import { hasPerPersonSalary } from "./projection-year-handlers/other-wages";
import { isWorkingYear } from "./projection-year-handlers/year-phase";
import type { ProjectionInput } from "./types/projection-result";

type PlanYearInput = Pick<
  ProjectionInput,
  | "asOfDate"
  | "gapYearStopSaving"
  | "retirementYear"
  | "retirementYearByPerson"
  | "retirementYearWorkMonths"
  | "salaryByPerson"
  | "workingYearsByPerson"
> &
  Required<
    Pick<ProjectionInput, "contributionSpecs" | "baseYearEmployerMatch">
  >;

/** The first year's saving: `yearly`, a whole year at today's setup, employer money and money over
 *  a limit included; `until`, the share of the year it runs (below 1: retirement in the year). */
type PlanYearSaving = { yearly: number; until: number };

/** The saving of the plan's first year; null when it's retired. Someone not at work today (a job
 *  that starts later, or a working life that ended before this year) saves none. A job held today
 *  that ends later this year counts whole: readers count to the as-of day, when it still runs. */
export function planYearSaving(input: PlanYearInput): PlanYearSaving | null {
  const year = input.asOfDate.getFullYear();
  const working = isWorkingYear(input, year);
  // The retirement year's earners still to stop; one stopping this month can have 0 months left.
  const months = working ? undefined : input.retirementYearWorkMonths;
  if (!working && !months) return null;
  const left = planMonthsLeft(input.asOfDate);
  const until = months
    ? 1 - (left - Math.max(...Object.values(months))) / MONTHS_PER_YEAR
    : 1;

  const spans = Object.entries(workingYearsOf(input));
  const ended = spans.filter(([, w]) => w.end !== null && w.end < year);
  const notStarted = spans.filter(([, w]) => w.start !== null);
  const earners = Object.keys(
    hasPerPersonSalary(input)
      ? { ...input.salaryByPerson }
      : workingYearsOf(input),
  );
  const away = new Set([
    ...[...ended, ...notStarted].map(([id]) => id),
    ...(months ? earners.filter((id) => !(id in months)) : []),
  ]);
  const nobodyAtWork = away.size > 0 && earners.every((id) => away.has(id));
  if (nobodyAtWork || (ended.length > 0 && input.gapYearStopSaving))
    return { yearly: 0, until };

  const specs = input.contributionSpecs.filter(
    (s) => s.personId == null || !away.has(String(s.personId)),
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
