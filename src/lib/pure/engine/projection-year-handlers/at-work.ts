/** Who is at work in a projected year, and each one's pay in it, from their jobs' dates. */
import {
  jobShares,
  lastJob,
  monthsAtWork,
  monthsHeld,
  paidWithoutJob,
  planMonths,
  type PlanJob,
  sumOfShares,
  wholeYear,
} from "@/lib/pure/household/job-pay";
import { MONTHS_PER_YEAR } from "../../../constants";
import { sumBy } from "../../../utils/math";
import type { ProjectionInput } from "../types/projection-result";
import type { JobsPay, PayTrack, YearPay } from "../types/year-pay";
import { hasPerPersonSalary } from "./other-wages";
import type { ProjectionContext } from "./types";

/** Before any plan: the start of a job given with no dates. */
const ALWAYS = { startDate: "1900-01-01", endDate: null };

/** The household's jobs as the engine pays them: the input's, and pay with no job listed as a job
 *  held throughout (each person's, or the household's one salary's). */
function planJobsOf(
  input: Pick<
    ProjectionInput,
    "jobs" | "salaryByPerson" | "salaryPersonId" | "currentSalary"
  >,
): readonly PlanJob[] {
  const listed = input.jobs ?? [];
  const always = (personId: number | null, pay: number): PlanJob => ({
    ...ALWAYS,
    personId,
    pay,
    otherWages: 0,
  });
  if (!hasPerPersonSalary(input))
    return listed.length > 0
      ? listed
      : [always(input.salaryPersonId ?? null, input.currentSalary)];
  return Object.entries(input.salaryByPerson!).flatMap(([id, pay]) => {
    const own = listed.filter((job) => job.personId === Number(id));
    return own.length > 0 ? own : [always(Number(id), pay)];
  });
}

/** What a year's pay reads of the plan's input. */
export type PayInput = Pick<
  ProjectionInput,
  | "asOfDate"
  | "retirementYear"
  | "retirementYearByPerson"
  | "retirementYearWorkMonths"
  | "jobs"
  | "salaryByPerson"
  | "salaryPersonId"
  | "currentSalary"
  | "perPersonSalaryOverrides"
> & {
  salaryOverrides: readonly { year: number; value: number }[];
};

/** The jobs, and the salary changes by year: the household's, and each person's by person id. */
type PayRules = Pick<
  ProjectionContext,
  | "jobs"
  | "hasPerPersonSalary"
  | "salaryOverrideMap"
  | "perPersonSalaryOverrides"
>;

export function payRulesOf(input: PayInput): PayRules {
  const perPersonSalaryOverrides = new Map<number, Map<number, number>>();
  for (const change of input.perPersonSalaryOverrides ?? []) {
    const { year, personId, value } = change;
    const own = perPersonSalaryOverrides.get(year) ?? new Map<number, number>();
    perPersonSalaryOverrides.set(year, own.set(personId, value));
  }
  return {
    jobs: planJobsOf(input),
    hasPerPersonSalary: hasPerPersonSalary(input),
    salaryOverrideMap: new Map(
      input.salaryOverrides.map((o) => [o.year, o.value]),
    ),
    perPersonSalaryOverrides,
  };
}

/** One earner: their jobs' places in `jobs`, and whose pay it is (null: the household's one
 *  salary). */
type Earner = { id: number | null; places: readonly number[] };

/** The earners the plan pays. */
export function earnersOf({
  jobs,
  hasPerPersonSalary,
}: Pick<PayRules, "jobs" | "hasPerPersonSalary">): Earner[] {
  const places = jobs.map((_, i) => i);
  if (!hasPerPersonSalary) return [{ id: null, places }];
  const ids = [...new Set(jobs.map((job) => job.personId))];
  return ids.map((id) => ({
    id,
    places: places.filter((i) => jobs[i]!.personId === id),
  }));
}

/** The plan's dates that an earner's pay in `year` reads. */
function payYearOf(input: PayInput, jobs: readonly PlanJob[], year: number) {
  const personId = jobs[0]?.personId ?? null;
  return {
    year,
    asOf: input.asOfDate,
    retirementYear: input.retirementYear,
    workMonths:
      personId === null
        ? undefined
        : input.retirementYearWorkMonths?.[personId],
  };
}

/** Whether a job runs into `year`. One with a last day runs to it, whatever retirement age is typed;
 *  one with none stops when its person's typed retirement year comes before the plan's. */
export function runsInto(
  input: Pick<PayInput, "retirementYear" | "retirementYearByPerson">,
  job: Pick<PlanJob, "personId" | "endDate">,
  year: number,
): boolean {
  if (job.endDate !== null || job.personId === null) return true;
  const typed = input.retirementYearByPerson?.[job.personId];
  return typed === undefined || typed >= input.retirementYear || year < typed;
}

/** Each of an earner's jobs' shares of `year`, and the share with any job (`jobShares`): none for a
 *  job that has stopped (`runsInto`). */
function sharesIn(input: PayInput, jobs: readonly PlanJob[], year: number) {
  const running = jobs.filter((job) => runsInto(input, job, year));
  const { shares, worked } = jobShares(running, payYearOf(input, jobs, year));
  return {
    worked,
    shares: jobs.map((job) => {
      const k = running.indexOf(job);
      return k < 0 ? 0 : shares[k]!;
    }),
  };
}

/** Whether a job has started by the end of `year`, over since or not. */
const startedBy = (job: PlanJob, year: number) =>
  monthsHeld({ ...job, endDate: null }, wholeYear(year)) > 0;

/** `year`'s pay: each earner's jobs at their pay with its raises (`track`), for the months each is
 *  held. A salary change is a yearly rate, paid for the months with any job; one set in a year with
 *  none (`paidWithoutJob`) is paid whole. */
export function payInYear(
  { input, ...rules }: PayRules & { input: PayInput },
  track: PayTrack,
  year: number,
): YearPay {
  const planYear = input.asOfDate.getFullYear();
  const paid = earnersOf(rules).map(({ id, places }) => {
    const jobs = places.map((i) => rules.jobs[i]!);
    const { shares, worked } = sharesIn(input, jobs, year);
    const inYear = (of: (job: PlanJob, k: number) => number) =>
      sumOfShares(shares, (k) => of(jobs[k]!, k));
    const atWork = worked > 0;
    const changeIn = (y: number) =>
      id === null
        ? rules.salaryOverrideMap.get(y)
        : rules.perPersonSalaryOverrides.get(y)?.get(id);
    const byHand =
      !atWork &&
      paidWithoutJob(
        { year, planYear },
        (y) => sharesIn(input, jobs, y).worked > 0,
        changeIn,
      );
    // Someone past their typed retirement year whose job has no last day isn't paid, but their
    // contribution rows run on: their pay is read beside those rows, by the job's own dates.
    const onRows =
      atWork || jobs.every((job) => runsInto(input, job, year))
        ? { shares, worked }
        : jobShares(jobs, payYearOf(input, jobs, year));
    // An earner has at least one job (planJobsOf).
    const jobsPay =
      onRows.worked > 0
        ? sumOfShares(onRows.shares, (k) => jobs[k]!.pay)
        : lastJob(jobs)!.pay;
    const typed = track.typed.get(id);
    const pay = () => {
      if (byHand) return typed ?? jobsPay;
      if (!atWork) return 0;
      return typed === undefined
        ? inYear((_, k) => track.byJob[places[k]!]!)
        : typed * worked;
    };
    return {
      id: id ?? jobs[0]?.personId ?? null,
      pay: pay(),
      away: !atWork && !byHand,
      byHand,
      held: onRows.worked > 0 || byHand,
      started: jobs.some((job) => startedBy(job, year)),
      jobsPay,
      other: inYear((job) => job.otherWages),
    };
  });
  const named = paid.filter(
    (p): p is typeof p & { id: number } => p.id !== null,
  );
  // A plain loop: these maps are built in every projected year.
  const mapOf = (of: (p: (typeof named)[number]) => number) => {
    const map = new Map<number, number>();
    for (const p of named) map.set(p.id, of(p));
    return map;
  };
  return {
    salary: sumBy(paid, (p) => p.pay),
    byPerson: rules.hasPerPersonSalary ? mapOf((p) => p.pay) : new Map(),
    jobsPay: {
      total: sumBy(paid, (p) => p.jobsPay),
      byPerson: mapOf((p) => p.jobsPay),
      otherByPerson: mapOf((p) => p.other),
    },
    jobsPayHeld: sumBy(
      paid.filter((p) => p.held),
      (p) => p.jobsPay,
    ),
    away: named.filter((p) => p.away).map((p) => p.id),
    nobodyAtWork: paid.every((p) => p.away),
    someoneStopped: paid.some((p) => p.away && p.started),
    paidByHand: named.filter((p) => p.byHand).map((p) => p.id),
  };
}

/** Each year's pay at today's pay, before raises (`payInYear`): what sizes that year's
 *  contribution rows, and who is paid in it. */
export function todaysPayByYear(input: PayInput): (year: number) => YearPay {
  const rules = payRulesOf(input);
  const track: PayTrack = {
    byJob: rules.jobs.map((job) => job.pay),
    typed: new Map(),
  };
  return (year) => payInYear({ input, ...rules }, track, year);
}

/** A person's jobs; pay that names no one is theirs. */
const jobsOf = (ctx: Pick<ProjectionContext, "jobs">, personId: number) =>
  ctx.jobs.filter((job) => (job.personId ?? personId) === personId);

/** The months from January a person worked before the plan starts, at jobs still in it (one that
 *  ended before has its own wages, `firstYearWagesBefore`). */
export function monthsBeforePlan(
  ctx: Pick<ProjectionContext, "input" | "jobs">,
  personId: number,
): number {
  const { asOfDate } = ctx.input;
  const year = asOfDate.getFullYear();
  const { start } = planMonths(year, asOfDate);
  return monthsAtWork(jobsOf(ctx, personId), { year, start: 0, end: start });
}

/** A person's pay over year 0's whole calendar year, for each dollar of its yearly rate in the plan
 *  (`payInYear`): their jobs' for the months each is held. 1 for pay with no job. */
export function yearZeroPayShare(
  ctx: Pick<ProjectionContext, "input" | "jobs">,
  personId: number,
  jobsPay: JobsPay,
): number {
  const months = wholeYear(ctx.input.asOfDate.getFullYear());
  const jobs = jobsOf(ctx, personId);
  const inPlan =
    (jobsPay.byPerson.get(personId) ?? 0) +
    (jobsPay.otherByPerson.get(personId) ?? 0);
  if (inPlan <= 0 || monthsAtWork(jobs, months) === 0) return 1;
  const inYear = sumBy(
    jobs,
    (job) => (job.pay + job.otherWages) * monthsHeld(job, months),
  );
  return inYear / MONTHS_PER_YEAR / inPlan;
}
