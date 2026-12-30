/** A contribution row's money over the checks a job pays in the tax year (the cap pass's input). */
import type { CapPerson } from "./contribution-caps.types";
import { type CheckBasis, checkShare } from "@/lib/pure/paycheck/year-paydays";
import { coveredChecks } from "./row-checks";
import {
  type ContributionRow,
  type JobRef,
  type JobSalaryRef,
  jobPayFor,
} from "./contribution-rows";
import { contributionRowAmounts } from "./row-amounts";

/** A job's pay for the cap pass: `limitPay` for IRA and 415(c) (absent: `totalComp`), its `checks`
 *  this tax year (absent: a year at its rate) and whether it `ended`. */
export type CapJobPay = JobSalaryRef & {
  totalComp?: number;
  limitPay?: number;
  checks?: CheckBasis & { total: number };
  ended?: true;
};

/** The salary a job's checks this year pay. */
export const salaryThisYear = ({ salary, checks }: CapJobPay): number =>
  checks ? salary * checkShare(checks.total, checks.salaryDivisor) : salary;

/** A person as the cap pass reads them: its wages come from the jobs' pay. */
export type CapPassPerson = Omit<CapPerson, "wages">;

/** The jobs a row's money runs on and their pay. `rowChecks`: by row id, the checks this tax year of a
 *  row with no job of its own (absent: every payday of the job it runs on). */
export type RowChecks = {
  activeJobs: readonly JobRef[];
  jobSalaries: readonly CapJobPay[];
  rowChecks?: ReadonlyMap<number, number>;
};

/**
 * contributionRowAmounts over the checks a row's job pays this year: a row's regular-check money by
 * its covered checks (coveredChecks), and its match's pay by the salary divisor; bonus-check money is
 * as given (the caller leaves out a bonus the job doesn't pay).
 */
export function rowAmountsOverChecks(
  rows: readonly ContributionRow[],
  { activeJobs, jobSalaries, rowChecks }: RowChecks,
) {
  const full = contributionRowAmounts(rows, activeJobs, jobSalaries);
  const shares = new Map(
    rows.map((c) => {
      const job = jobPayFor(c, jobSalaries)?.checks;
      if (!job) return [c.id, { money: 1, pay: 1 }];
      const checks =
        c.jobId === null ? (rowChecks?.get(c.id) ?? job.paydays) : job.total;
      return [
        c.id,
        {
          money: checkShare(checks, coveredChecks(c, job)),
          pay: checkShare(checks, job.salaryDivisor),
        },
      ];
    }),
  );
  if ([...shares.values()].every((s) => s.money === 1 && s.pay === 1))
    return full;
  const regular = contributionRowAmounts(
    rows,
    activeJobs,
    jobSalaries.map((js) => ({ ...js, bonusGross: 0 })),
  );
  const overChecks = (
    all: Map<number, number>,
    reg: Map<number, number>,
    side: "money" | "pay",
  ) =>
    new Map(
      rows.map((c) => {
        const unpaid = 1 - shares.get(c.id)![side];
        return [c.id, all.get(c.id)! - reg.get(c.id)! * unpaid];
      }),
    );
  return {
    ...full,
    annualById: overChecks(full.annualById, regular.annualById, "money"),
    salaryById: overChecks(full.salaryById, regular.salaryById, "pay"),
  };
}
