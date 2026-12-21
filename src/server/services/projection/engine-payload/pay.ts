/** The engine payload's pay: each followed job's pay this year, and the salaries set by year. */
import { NO_YEAR_PAY, thisYearJobPay } from "@/lib/pure/household/compensation";
import type { SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import { projectedJobPay } from "@/lib/pure/household/projected-pay";
import { toNumber } from "@/lib/utils/numbers";
import { sumBy } from "@/lib/utils/math";
import type { applyProfiles, RetirementData } from "./load";
import { heldInYear } from "@/lib/pure/contributions/cap-request";
import { hasJobEnded } from "@/lib/pure/household/profiles";

type PayloadJob = Awaited<
  ReturnType<typeof applyProfiles>
>["patchedJobs"][number];

/** Each followed job's pay on the active Salary Profile, the household's total, and this year's
 *  pay at each job that ended before `asOf` this year (`endedThisYear`: its money is already in). */
export function payByJob(
  jobs: {
    activeJobs: PayloadJob[];
    patchedJobs: readonly PayloadJob[];
    asOf: Date;
  },
  salaryProfileActiveMap: SalaryProfileActiveMap,
  currentYear: number,
) {
  const { activeJobs, patchedJobs, asOf } = jobs;
  // A job with no pay recorded counts as $0, and payloadJobYears names it.
  const thisYearPay = (j: { id: number }) =>
    thisYearJobPay(j, salaryProfileActiveMap, undefined, currentYear) ??
    NO_YEAR_PAY;
  const endedThisYear = patchedJobs
    .filter((j) => heldInYear(j, currentYear) && hasJobEnded(j, asOf))
    .map((job) => ({ job, ...thisYearPay(job) }));
  const jobSalaries = activeJobs.map((j) => ({
    job: j,
    // An account takes from the bonus only when set to (fromBonus).
    ...projectedJobPay(salaryProfileActiveMap, j.id, currentYear),
    // This year's, the set bonus when there is one: for this year's contribution lines
    // (display specs), never for growth.
    bonusGrossThisYear: thisYearPay(j).bonusGross,
  }));
  // Base salaries plus the formula bonus: the engine's compounding baseline. Percent-of-pay
  // contributions and the match read base pay (projectedJobPay's `salary`).
  const totalCompensation = sumBy(jobSalaries, (js) => js.totalComp);

  return { jobSalaries, totalCompensation, endedThisYear };
}

/** Each earner's salary, the salaries set by year, and the rows that switch profiles instead. */
export function salariesByPerson(
  jobSalaries: ReturnType<typeof payByJob>["jobSalaries"],
  primaryPerson: { id: number },
  salaryOverrideRows: RetirementData["salaryOverrideRows"],
) {
  // Each person's one followed job's pay (`projectionJobs`): the engine's compounding
  // baseline, with the formula bonus (the pinned one is this year's lines only).
  const salaryByPerson: Record<number, number> = Object.fromEntries(
    jobSalaries.map((js) => [js.job.personId, js.totalComp]),
  );
  const hasMultiplePeople = Object.keys(salaryByPerson).length > 1;
  // One earner: the household salary is theirs (maybe not the primary's).
  const earnerIds = Object.keys(salaryByPerson).map(Number);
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
