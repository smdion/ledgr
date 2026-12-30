/** A person's jobs in the year Paycheck prices, each job's year in the header's views: the one it
 *  shows, one that ended in the year and one held beside the shown job. */
import {
  type JobPayYear,
  paidThrough,
} from "@/lib/pure/household/income-by-view";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { jobYearEarnings } from "@/lib/pure/paycheck/job-year-earnings";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { countPeriodsElapsed } from "@/lib/pure/paycheck/pay-periods-in-year";
import { jobScheduleDates } from "@/lib/pure/paycheck/paycheck-input";
import { salaryDivisor } from "@/lib/pure/paycheck/year-paydays";
import { calendarYear } from "@/lib/utils/date";
import {
  jobPaycheckSetup,
  type PaycheckData,
} from "@/server/services/paycheck/paycheck-setup";

type Job = PaycheckData["effectiveJobs"][number];
type Person = PaycheckData["people"][number];

/** Why Paycheck can't price an ended job: no withholding table for its W-4 status and step 2(c)
 *  box, no tax data for the year picked, no Salary Profile entry, or no Paycheck job or person. */
export type EndedJobUnpriced =
  "no-table" | "no-tax-year" | "no-salary" | "no-job";

const UNPRICED_TEXT: Record<EndedJobUnpriced, readonly [string, string]> = {
  "no-tax-year": [
    "has no tax data stored for the year picked",
    "An admin can add that year's tax data in Settings → Reference Data, or pick another year.",
  ],
  "no-table": [
    "has no withholding table (Tax Brackets) for its W-4 status and step 2(c) box",
    "An admin can add the table in Settings → Reference Data.",
  ],
  "no-salary": [
    "has no salary in the active Salary Profile",
    "Add its salary in Profiles → Salary.",
  ],
  "no-job": [
    "has no matching job or person for Paycheck to price it with",
    "Check the job and its person under Historical → Jobs.",
  ],
};

/** The note for a job Paycheck can't price (its end date when it ended); `counted` says what the
 *  page counts instead. */
export function unpricedJobNote(
  job: { employerName: string; endDate: string | null },
  why: EndedJobUnpriced,
  counted: string,
) {
  const [reason, fix] = UNPRICED_TEXT[why];
  const ended = job.endDate ? ` (ended ${job.endDate})` : "";
  return `The job at ${job.employerName}${ended} ${reason}, so ${counted}. ${fix}`;
}

/** A job's year in each view, its checks priced on that view's contributions, or why it can't be
 *  priced. `sandbox`: with the What-If (the shown job only). `ended`: it ended in the year, so its
 *  last day prices it. */
export function jobPayYear(
  data: PaycheckData,
  job: Job,
  person: Person,
  { sandbox, ended }: { sandbox: boolean; ended: boolean },
) {
  // No W-4 status: the job has no entry in the active Salary Profile (an entry is complete).
  if (job.w4FilingStatus == null) return { unpriced: "no-salary" as const };
  if (!data.resolvedTax) return { unpriced: "no-tax-year" as const };
  const { endDate, payCalendar } = jobScheduleDates(job);
  const endedOn = ended && endDate ? { endedOn: endDate } : {};
  const priced = (view: ViewMode) => {
    const setup = jobPaycheckSetup(data, job, person, {
      sandbox,
      ...endedOn,
      view,
    });
    return setup && { setup, paycheck: calculatePaycheck(setup.paycheckInput) };
  };
  const yearOf = ({
    setup,
    paycheck,
  }: NonNullable<ReturnType<typeof priced>>) =>
    jobYearEarnings({
      salary: setup.salary,
      divisor: salaryDivisor(setup.paycheckInput),
      paycheck,
      contributionAccounts: setup.contributionInputs,
      deductions: setup.deductions,
    });

  const yearEnd = priced("blended");
  const soFar = priced("ytd");
  const projected = filterActiveJobs([job], data.asOfDate).length
    ? priced("projected")
    : null;
  if (!yearEnd || !soFar) return { unpriced: "no-table" as const };
  // Paid so far: its checks to today, or to its last day when that has passed.
  const through =
    ended && endDate && endDate < data.asOfDate ? endDate : data.asOfDate;
  const paidChecks = Math.min(
    countPeriodsElapsed(through, job.payPeriod!, payCalendar),
    soFar.paycheck.periodsPerYear,
  );
  const pay: JobPayYear = {
    projected: projected && yearOf(projected),
    yearEnd: yearOf(yearEnd),
    soFar: paidThrough(soFar.paycheck, soFar.setup.salary, paidChecks),
  };
  return {
    unpriced: null,
    pay,
    /** The year's checks one by one, on what the year puts in. */
    yearSchedule: yearEnd.paycheck.yearSchedule,
    /** Its bonus has no date and it ends this year: not counted. */
    bonusUndated:
      yearEnd.paycheck.bonusUndated && yearEnd.paycheck.bonusAfterEnd,
  };
}

/** The year whose other jobs Paycheck counts: the as-of year (the Projection's year 0), or a
 *  picked year for a person with no current job (a current job's checks are the as-of year's).
 *  Never a stand-in year whose tables price it. */
const otherJobsYear = (data: PaycheckData, shownJobId?: number) =>
  (shownJobId === undefined ? data.input?.taxYearOverride : undefined) ??
  data.asOfDate.getFullYear();

/** A person's jobs in `otherJobsYear` but the shown one, each priced once (`jobPayYear`): ended in
 *  that year, or held in the as-of year. `unpricedNotes`: one per job Paycheck can't price, its
 *  pay not counted. */
export function otherJobYears(
  data: PaycheckData,
  person: Person,
  shownJobId?: number,
) {
  const year = otherJobsYear(data, shownJobId);
  const theirs = data.effectiveJobs.filter(
    (j) => j.personId === person.id && j.id !== shownJobId && !j.isSpeculative,
  );
  const endsIn = (j: Job) =>
    j.endDate == null ? null : calendarYear(String(j.endDate));
  const endedJobs = theirs.filter((j) => endsIn(j) === year);
  const heldJobs =
    year === data.asOfDate.getFullYear()
      ? theirs.filter(
          (j) =>
            calendarYear(String(j.startDate)) <= year &&
            (endsIn(j) ?? Infinity) > year,
        )
      : [];
  const priced = [...endedJobs, ...heldJobs].map((job) => ({
    job,
    year: jobPayYear(data, job, person, {
      sandbox: false,
      ended: endedJobs.includes(job),
    }),
  }));
  return {
    endedJobs,
    jobs: priced.flatMap((p) => (p.year.unpriced === null ? p.year.pay : [])),
    undatedBonusEmployers: priced
      .filter((p) => p.year.unpriced === null && p.year.bonusUndated)
      .map((p) => p.job.employerName),
    unpricedNotes: priced.flatMap(({ job, year: { unpriced } }) =>
      unpriced === null
        ? []
        : [
            unpricedJobNote(
              {
                ...job,
                endDate: endedJobs.includes(job)
                  ? String(job.endDate).slice(0, 10)
                  : null,
              },
              unpriced,
              "Paycheck and Taxes don't count its pay this year",
            ),
          ],
    ),
  };
}
