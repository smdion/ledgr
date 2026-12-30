/** A person's other jobs in the year Paycheck prices (ended in it, or held beside the shown job),
 *  each as Paycheck prices it. */
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { jobYearEarnings } from "@/lib/pure/paycheck/job-year-earnings";
import { salaryDivisor } from "@/lib/pure/paycheck/year-paydays";
import { countPeriodsElapsed } from "@/lib/pure/paycheck/pay-periods-in-year";
import { endedJobChecks } from "@/lib/pure/paycheck/ended-job-pay";
import { withheldThroughPeriod } from "@/lib/pure/paycheck/year-schedule";
import { jobScheduleDates } from "@/lib/pure/paycheck/paycheck-input";
import { computeAnnualEarnings } from "@/lib/pure/household/household-income";
import { incomeThrough } from "@/lib/pure/household/income-by-view";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { calendarYear } from "@/lib/utils/date";
import {
  jobPaycheckSetup,
  type PaycheckData,
} from "@/server/services/paycheck/paycheck-setup";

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

/** An ended job paid to its end from its own Salary Profile entry, no What-If: its year's
 *  earnings (`computeAnnualEarnings`) and federal + FICA withheld, or why it can't be priced. */
export function endedJobYear(
  data: PaycheckData,
  job: PaycheckData["effectiveJobs"][number],
  person: PaycheckData["people"][number],
) {
  // No W-4 status: the job has no entry in the active Salary Profile (an entry is complete).
  if (job.w4FilingStatus == null) return { unpriced: "no-salary" as const };
  if (!data.resolvedTax) return { unpriced: "no-tax-year" as const };
  const dates = jobScheduleDates(job);
  const end = dates.endDate!;
  const ended = jobPaycheckSetup(data, job, person, {
    sandbox: false,
    endedOn: end,
  });
  if (!ended) return { unpriced: "no-table" as const };
  const endedPaycheck = calculatePaycheck(ended.paycheckInput);
  const pay = endedJobChecks(
    { ...job, payPeriod: job.payPeriod!, endDate: String(job.endDate) },
    endedPaycheck.bonusEstimate.bonusGross,
  );
  // Paid so far: its checks to today, or to its end when that's passed (the earnings count to the
  // end either way).
  const paid = Math.min(
    countPeriodsElapsed(
      end < data.asOfDate ? end : data.asOfDate,
      job.payPeriod!,
      dates.payCalendar,
    ),
    endedPaycheck.periodsPerYear,
  );
  return {
    unpriced: null,
    bonusUndated: endedPaycheck.bonusUndated,
    withheld: withheldThroughPeriod(endedPaycheck.yearSchedule, paid),
    soFar: incomeThrough(endedPaycheck, paid),
    year: computeAnnualEarnings({
      salary: ended.salary,
      salaryDivisor: pay.salaryDivisor,
      paycheck: endedPaycheck,
      contributionAccounts: ended.contributionInputs,
      deductions: ended.deductions,
      checks: pay.checks,
      bonusPaid: pay.bonusPaid,
    }),
  };
}

/** A job held in the as-of year and not ended in it (beside the shown job, or starting later),
 *  priced as the shown job is, with no What-If: its checks in the year, its earnings and its
 *  federal + FICA withheld so far; or why it can't be priced. */
function heldJobYear(
  data: PaycheckData,
  job: PaycheckData["effectiveJobs"][number],
  person: PaycheckData["people"][number],
) {
  if (job.w4FilingStatus == null) return { unpriced: "no-salary" as const };
  if (!data.resolvedTax) return { unpriced: "no-tax-year" as const };
  const held = jobPaycheckSetup(data, job, person, {
    sandbox: false,
    year: true,
  });
  if (!held) return { unpriced: "no-table" as const };
  const paycheck = calculatePaycheck(held.paycheckInput);
  return {
    unpriced: null,
    bonusUndated: paycheck.bonusUndated && paycheck.bonusAfterEnd,
    withheld: withheldThroughPeriod(
      paycheck.yearSchedule,
      paycheck.periodsElapsedYtd,
    ),
    soFar: incomeThrough(paycheck, paycheck.periodsElapsedYtd),
    year: jobYearEarnings({
      salary: held.salary,
      divisor: salaryDivisor(held.paycheckInput),
      paycheck,
      contributionAccounts: held.contributionInputs,
      deductions: held.deductions,
    }).earnings,
  };
}

/** The year whose other jobs Paycheck counts: the as-of year (the Projection's year 0), or a
 *  picked year for a person with no current job (a current job's checks are the as-of year's).
 *  Never a stand-in year whose tables price it. */
const otherJobsYear = (data: PaycheckData, shownJobId?: number) =>
  (shownJobId === undefined ? data.input?.taxYearOverride : undefined) ??
  data.asOfDate.getFullYear();

/** A person's jobs in `otherJobsYear` but the shown one, each priced once: ended in that year
 *  (`endedJobYear`), else held in the as-of year (`heldJobYear`). `withheld`: their federal +
 *  FICA withheld so far; `unpricedNotes`: one per job Paycheck can't price, its pay not counted. */
export function otherJobYears(
  data: PaycheckData,
  person: PaycheckData["people"][number],
  shownJobId?: number,
) {
  const year = otherJobsYear(data, shownJobId);
  const theirs = data.effectiveJobs.filter(
    (j) => j.personId === person.id && j.id !== shownJobId && !j.isSpeculative,
  );
  const endsIn = (j: (typeof theirs)[number]) =>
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
  const priced = [
    ...endedJobs.map((job) => ({ job, ...endedJobYear(data, job, person) })),
    ...heldJobs.map((job) => ({ job, ...heldJobYear(data, job, person) })),
  ];
  const counted = priced.flatMap((e) => (e.unpriced === null ? [e] : []));
  const heldToday = filterActiveJobs(theirs, data.asOfDate);
  return {
    endedJobs,
    jobs: counted.map((e) => ({
      earnings: e.year,
      soFar: e.soFar,
      isCurrent: heldToday.includes(e.job),
    })),
    undatedBonusEmployers: counted
      .filter((e) => e.bonusUndated)
      .map((e) => e.job.employerName),
    withheld: {
      federal: roundToCents(sumBy(counted, (e) => e.withheld.federal)),
      fica: roundToCents(sumBy(counted, (e) => e.withheld.fica)),
    },
    unpricedNotes: priced.flatMap(({ job, unpriced }) =>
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
