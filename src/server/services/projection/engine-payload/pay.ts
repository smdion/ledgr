/** The engine payload's pay: each job's this year, and the salaries set by year. */
import { NO_YEAR_PAY, thisYearJobPay } from "@/lib/pure/household/compensation";
import type { SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import type { PlanJob } from "@/lib/pure/household/job-pay";
import { projectedJobPay } from "@/lib/pure/household/projected-pay";
import { toNumber } from "@/lib/utils/numbers";
import { sumBy } from "@/lib/utils/math";
import type { applyProfiles, RetirementData } from "./load";
import { heldInYear } from "@/lib/pure/contributions/job-in-year";
import { hasJobEnded, type JobLike } from "@/lib/pure/household/profiles";

type PayloadJob = Awaited<
  ReturnType<typeof applyProfiles>
>["patchedJobs"][number];

/** The plan's jobs as the engine pays them, on a Salary Profile: base salary plus the formula bonus,
 *  its compounding baseline, and their other wages (by job id). */
export const planJobsOn = (
  planned: readonly (JobLike & { id: number })[],
  salaries: SalaryProfileActiveMap,
  year: number,
  otherWages: ReadonlyMap<number, number>,
): PlanJob[] =>
  planned.map((job) => ({
    personId: job.personId,
    startDate: job.startDate,
    endDate: job.endDate,
    pay: projectedJobPay(salaries, job.id, year).totalComp,
    otherWages: otherWages.get(job.id) ?? 0,
  }));

/** Each job's pay on the active Salary Profile: the planned jobs', today's and the household's total
 *  today; and this year's at each job that ended before `today` this year (`endedThisYear`: its
 *  money is already in). */
export function payByJob(
  jobs: {
    /** `todaysJobs`, of the `planned` ones. */
    activeJobs: PayloadJob[];
    planned: PayloadJob[];
    patchedJobs: readonly PayloadJob[];
    today: Date;
  },
  salaryProfileActiveMap: SalaryProfileActiveMap,
  currentYear: number,
) {
  const { activeJobs, planned, patchedJobs, today } = jobs;
  // A job with no pay recorded counts as $0, and payloadJobYears names it.
  const thisYearPay = (j: { id: number }) =>
    thisYearJobPay(j, salaryProfileActiveMap, undefined, currentYear) ??
    NO_YEAR_PAY;
  const endedThisYear = patchedJobs
    .filter((j) => heldInYear(j, currentYear) && hasJobEnded(j, today))
    .map((job) => ({ job, ...thisYearPay(job) }));
  const plannedSalaries = planned.map((j) => ({
    job: j,
    // An account takes from the bonus only when set to (fromBonus).
    ...projectedJobPay(salaryProfileActiveMap, j.id, currentYear),
    // This year's, the set bonus when there is one: for this year's contribution lines
    // (display specs), never for growth.
    bonusGrossThisYear: thisYearPay(j).bonusGross,
  }));
  const jobSalaries = plannedSalaries.filter((js) =>
    activeJobs.includes(js.job),
  );
  // Base salaries plus the formula bonus: the engine's compounding baseline. Percent-of-pay
  // contributions and the match read base pay (projectedJobPay's `salary`).
  const totalCompensation = sumBy(jobSalaries, (js) => js.totalComp);

  return { jobSalaries, plannedSalaries, totalCompensation, endedThisYear };
}

/** Each earner's salary, the salaries set by year, and the rows that switch profiles instead. */
export function salariesByPerson(
  jobSalaries: ReturnType<typeof payByJob>["jobSalaries"],
  primaryPerson: { id: number },
  salaryOverrideRows: RetirementData["salaryOverrideRows"],
) {
  // Each person's pay today, with the formula bonus (the pinned one is this year's lines only).
  const earnerIds = [...new Set(jobSalaries.map((js) => js.job.personId))];
  const salaryByPerson: Record<number, number> = Object.fromEntries(
    earnerIds.map((id) => [
      id,
      sumBy(
        jobSalaries.filter((js) => js.job.personId === id),
        (js) => js.totalComp,
      ),
    ]),
  );
  const hasMultiplePeople = earnerIds.length > 1;
  // One earner: the household salary is theirs (maybe not the primary's).
  const soleEarnerId =
    earnerIds.length === 1 ? earnerIds[0]! : primaryPerson.id;

  // A salary override row that names a Contribution or Salary Profile is a profile switch.
  const plainSalaryOverrides = salaryOverrideRows.filter(
    (o) => !o.contributionProfileId && !o.salaryProfileId,
  );
  const profileSwitchOverrides = salaryOverrideRows.filter(
    (o) => !!o.contributionProfileId || !!o.salaryProfileId,
  );

  // Salary overrides from DB — household-level fallback (only when single person)
  const dbSalaryOverrides = plainSalaryOverrides
    .filter((o) => !hasMultiplePeople && o.personId === soleEarnerId)
    .map((o) => ({
      year: o.projectionYear,
      value: toNumber(o.overrideSalary),
      notes: o.notes ?? undefined,
    }));

  // Per-person salary overrides (all people) — excludes profile-switch rows
  const perPersonSalaryOverrides = plainSalaryOverrides.map((o) => ({
    personId: o.personId,
    year: o.projectionYear,
    value: toNumber(o.overrideSalary),
  }));

  return {
    salaryByPerson,
    hasMultiplePeople,
    soleEarnerId,
    profileSwitchOverrides,
    dbSalaryOverrides,
    perPersonSalaryOverrides,
  };
}
