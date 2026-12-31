import {
  thisYearJobPay,
  type SalaryProfileActiveMap,
} from "@/lib/pure/household/compensation";
import type { JobLike } from "@/lib/pure/household/profiles";
import { jobYears } from "@/lib/pure/household/work-months";
import { jobOtherWages } from "@/lib/pure/household/job-other-wages";
import { jobEarningLines } from "@/lib/pure/paycheck/paycheck-lines";
import { salaryUnreadable } from "@/lib/db/stored-salary-entries";
import { endedJobPay } from "@/lib/pure/paycheck/ended-job-pay";
import type { JobForPaycheckInput } from "@/lib/pure/paycheck/paycheck-input";
import type { PaycheckData } from "@/server/services/paycheck/paycheck-setup";
import {
  jobPayYear,
  unpricedJobNote,
  type EndedJobUnpriced,
} from "@/server/services/paycheck/ended-job-year";
import type { RetirementData } from "./load";

type Job = JobLike & { id: number; employerName: string };

/** The plan's job years (`jobYears`) and planned jobs' other pay (`jobOtherWages`) on the active
 *  Salary Profile, and a note per ended or planned job with no entry there: the Projection counts
 *  its pay as $0. An unreadable entry has its own note (`unreadableSalaryNotes`), and so has no
 *  active profile (`activeProfileRunNotes`). */
export function payloadJobYears<
  J extends Job &
    Parameters<typeof jobYears>[0][number] &
    Pick<JobForPaycheckInput, "firstCheckEarlyYear">,
>(
  planned: readonly J[],
  jobs: readonly J[],
  dates: Parameters<typeof jobYears>[2],
  salaries: SalaryProfileActiveMap,
  data: Pick<RetirementData, "salaryProfileRow" | "allEarnings"> & {
    paycheckData: PaycheckData;
  },
) {
  const unreadable = data.salaryProfileRow?.unreadable;
  const { asOf } = dates;
  // Its entry's base salary, this year's bonus (the set one when there is one), other pay per
  // check (`jobEarningLines`, as Paycheck reads it) and pay calendar.
  const compOf = (id: number) => {
    const entry = salaries.get(id);
    const pay = thisYearJobPay({ id }, salaries, undefined, asOf.getFullYear());
    if (!entry || !pay) return undefined;
    const { salary, bonusGross } = pay;
    const earnings = jobEarningLines(data.allEarnings, id, entry);
    return { salary, bonusGross, earnings, calendar: entry };
  };
  // An ended job's year-0 wages: Paycheck's federal wages for its real year (`jobPayYear`, its
  // pre-tax money taken off). One Paycheck can't price counts its pay before pre-tax money
  // (`endedJobPay`), named in a note with the reason (`unpricedWhy`).
  const { paycheckData } = data;
  const unpricedWhy = new Map<number, EndedJobUnpriced>();
  const endedPayOf = (job: J & { endDate: string }) => {
    const comp = compOf(job.id);
    if (!comp) return undefined;
    const paycheckJob = paycheckData.effectiveJobs.find((j) => j.id === job.id);
    const person = paycheckData.people.find(
      (p) => p.id === paycheckJob?.personId,
    );
    const priced =
      paycheckJob && person
        ? jobPayYear(paycheckData, paycheckJob, person, {
            sandbox: false,
            ended: true,
          })
        : { unpriced: "no-job" as const };
    if (priced.unpriced === null) {
      const { pay, bonusUndated } = priced;
      const wages = pay.yearEnd.earnings.federalWages;
      return { wages, bonusUndated, grossOnly: false };
    }
    unpricedWhy.set(job.id, priced.unpriced);
    const { startDate, endDate, firstCheckEarlyYear } = job;
    const dates = { startDate, endDate, firstCheckEarlyYear };
    const terms = { ...comp.calendar, ...dates };
    const { wages, bonusUndated } = endedJobPay(terms, comp);
    return { wages, bonusUndated, grossOnly: true };
  };
  const years = jobYears(planned, jobs, dates, endedPayOf);
  // With no profile, `activeProfileRunNotes` says so once instead.
  const noSalaryNote = (job: Job, ended = "") =>
    unreadable === undefined || salaryUnreadable(unreadable, job.id)
      ? []
      : [
          `The job at ${job.employerName}${ended} has no salary in the active Salary Profile, so the Projection counts its pay as $0. Add its salary in Profiles → Salary.`,
        ];
  const ended = years.unpricedJobs.flatMap((job) =>
    noSalaryNote(job, ` (ended ${job.endDate})`),
  );
  // A planned job (held now or later) with no pay recorded counts as $0 (`countedPay`).
  const held = planned
    .filter((job) => !salaries.has(job.id))
    .flatMap((job) => noSalaryNote(job));
  // A bonus with no month may be paid after the job's last day, so it isn't counted.
  const undated = years.undatedBonusJobs.map(
    (job) =>
      `The bonus from ${job.employerName} (ended ${job.endDate}) has no month in the active Salary Profile, so the Projection doesn't count it in this year's pay. Give it a month in Profiles → Salary to count it.`,
  );
  const grossOnly = years.grossOnlyJobs.map((job) =>
    unpricedJobNote(
      job,
      unpricedWhy.get(job.id)!,
      "the Projection counts its pay this year before its pre-tax money",
    ),
  );
  const other = jobOtherWages(planned, compOf);
  const unsalaried = other.unsalaried.map(
    (job) =>
      `The job at ${job.employerName} has other pay but no salary in the active Salary Profile, so the Projection doesn't count its other pay. Add its salary in Profiles → Salary.`,
  );
  return {
    ...years,
    otherWages: other.byJob,
    notes: [...ended, ...held, ...undated, ...grossOnly, ...unsalaried],
  };
}
