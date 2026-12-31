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
import type { ProjectionContext } from "./types";

/** Before any plan: the start of a job given with no dates. */
const ALWAYS = { startDate: "1900-01-01", endDate: null };

/** The household's jobs as the engine pays them: each earner's in the input, and the pay of one with
 *  none listed as a job held throughout. */
function planJobsOf(
  input: Pick<ProjectionInput, "jobs" | "salaryByPerson">,
): readonly PlanJob[] {
  return Object.entries(input.salaryByPerson).flatMap(([id, pay]) => {
    const personId = Number(id);
    const own = (input.jobs ?? []).filter((job) => job.personId === personId);
    return own.length > 0 ? own : [{ ...ALWAYS, personId, pay, otherWages: 0 }];
  });
}

/** What a year's pay reads of the plan's input. */
export type PayInput = Pick<
  ProjectionInput,
  | "asOfDate"
  | "withdrawalsStartYear"
  | "retirementYearByPerson"
  | "retirementYearWorkMonths"
  | "jobs"
  | "salaryByPerson"
  | "perPersonSalaryOverrides"
>;

/** The jobs, and the salary changes by year, each by person id. */
type PayRules = Pick<ProjectionContext, "jobs" | "perPersonSalaryOverrides">;

export function payRulesOf(input: PayInput): PayRules {
  const perPersonSalaryOverrides = new Map<number, Map<number, number>>();
  for (const change of input.perPersonSalaryOverrides ?? []) {
    const { year, personId, value } = change;
    const own = perPersonSalaryOverrides.get(year) ?? new Map<number, number>();
    perPersonSalaryOverrides.set(year, own.set(personId, value));
  }
  return { jobs: planJobsOf(input), perPersonSalaryOverrides };
}

/** One earner: their person id, and their jobs' places in `jobs`. */
type Earner = { id: number; places: readonly number[] };

/** The earners the plan pays. */
export function earnersOf(jobs: PayRules["jobs"]): Earner[] {
  const places = jobs.map((_, i) => i);
  const ids = [...new Set(jobs.map((job) => job.personId))];
  return ids.map((id) => ({
    id,
    places: places.filter((i) => jobs[i]!.personId === id),
  }));
}

/** The plan's dates that an earner's pay in `year` reads. */
function payYearOf(input: PayInput, id: number, year: number) {
  return {
    year,
    asOf: input.asOfDate,
    withdrawalsStartYear: input.withdrawalsStartYear,
    workMonths: input.retirementYearWorkMonths?.[id],
  };
}

/** Whether a job runs into `year`. One with a last day runs to it, whatever retirement age is typed;
 *  one with none stops when its person's typed retirement year comes before the plan's. */
export function runsInto(
  input: Pick<PayInput, "withdrawalsStartYear" | "retirementYearByPerson">,
  job: Pick<PlanJob, "personId" | "endDate">,
  year: number,
): boolean {
  if (job.endDate !== null) return true;
  const typed = input.retirementYearByPerson?.[job.personId];
  return (
    typed === undefined || typed >= input.withdrawalsStartYear || year < typed
  );
}

/** Each of an earner's jobs' shares of `year`, and the share with any job (`jobShares`): none for a
 *  job that has stopped (`runsInto`). */
function sharesIn(
  input: PayInput,
  { id, jobs }: { id: number; jobs: readonly PlanJob[] },
  year: number,
) {
  const running = jobs.filter((job) => runsInto(input, job, year));
  const { shares, worked } = jobShares(running, payYearOf(input, id, year));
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
  const paid = earnersOf(rules.jobs).map(({ id, places }) => {
    const jobs = places.map((i) => rules.jobs[i]!);
    const { shares, worked } = sharesIn(input, { id, jobs }, year);
    const inYear = (of: (job: PlanJob, k: number) => number) =>
      sumOfShares(shares, (k) => of(jobs[k]!, k));
    const atWork = worked > 0;
    const byHand =
      !atWork &&
      paidWithoutJob(
        { year, planYear },
        (y) => sharesIn(input, { id, jobs }, y).worked > 0,
        (y) => rules.perPersonSalaryOverrides.get(y)?.get(id),
      );
    // Someone past their typed retirement year whose job has no last day isn't paid, but their
    // contribution rows run on: their pay is read beside those rows, by the job's own dates.
    const onRows =
      atWork || jobs.every((job) => runsInto(input, job, year))
        ? { shares, worked }
        : jobShares(jobs, payYearOf(input, id, year));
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
      id,
      pay: pay(),
      away: !atWork && !byHand,
      byHand,
      held: onRows.worked > 0 || byHand,
      started: jobs.some((job) => startedBy(job, year)),
      jobsPay,
      other: inYear((job) => job.otherWages),
    };
  });
  // A plain loop: these maps are built in every projected year.
  const mapOf = (of: (p: (typeof paid)[number]) => number) => {
    const map = new Map<number, number>();
    for (const p of paid) map.set(p.id, of(p));
    return map;
  };
  return {
    salary: sumBy(paid, (p) => p.pay),
    byPerson: mapOf((p) => p.pay),
    jobsPay: {
      total: sumBy(paid, (p) => p.jobsPay),
      byPerson: mapOf((p) => p.jobsPay),
      otherByPerson: mapOf((p) => p.other),
    },
    jobsPayHeld: sumBy(
      paid.filter((p) => p.held),
      (p) => p.jobsPay,
    ),
    away: paid.filter((p) => p.away).map((p) => p.id),
    nobodyAtWork: paid.every((p) => p.away),
    someoneStopped: paid.some((p) => p.away && p.started),
    paidByHand: paid.filter((p) => p.byHand).map((p) => p.id),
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

const jobsOf = (ctx: Pick<ProjectionContext, "jobs">, personId: number) =>
  ctx.jobs.filter((job) => job.personId === personId);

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
