/** A contribution row's money over the checks a job pays in the tax year (the cap pass's input). */
import type { CapPerson } from "./contribution-caps.types";
import {
  type ContributionRow,
  type JobRef,
  type JobSalaryRef,
  jobPayFor,
} from "./contribution-rows";
import { contributionRowAmounts } from "./row-amounts";

/** A job's pay for the cap pass: salary and bonus, the IRA and 415(c) pay (`limitPay`; absent:
 *  `totalComp`), the `share` of a year's regular checks it pays (absent = all) and whether it
 *  `ended` before the date (its rows' money is already in). */
export type CapJobPay = JobSalaryRef & {
  totalComp?: number;
  limitPay?: number;
  share?: number;
  ended?: true;
};

/** A person as the cap pass reads them: its wages come from the jobs' pay. */
export type CapPassPerson = Omit<CapPerson, "wages">;

/** The jobs a row's money runs on, their pay, and the share of a year's checks a row with no job of
 *  its own takes (`ownRowShares`, by row id; absent = a whole year). */
export type RowChecks = {
  activeJobs: readonly JobRef[];
  jobSalaries: readonly CapJobPay[];
  ownRowShares?: ReadonlyMap<number, number>;
};

/**
 * contributionRowAmounts over each job's `share` of a year's regular checks: a row's regular-check
 * money and the pay its match uses are that share of a year's; bonus-check money is as given (the
 * caller leaves out a bonus the job doesn't pay).
 */
export function rowAmountsOverChecks(
  rows: readonly ContributionRow[],
  { activeJobs, jobSalaries, ownRowShares = new Map() }: RowChecks,
) {
  const full = contributionRowAmounts(rows, activeJobs, jobSalaries);
  const shares = [
    ...jobSalaries.map((js) => js.share),
    ...ownRowShares.values(),
  ];
  if (shares.every((share) => (share ?? 1) === 1)) return full;
  const regular = contributionRowAmounts(
    rows,
    activeJobs,
    jobSalaries.map((js) => ({ ...js, bonusGross: 0 })),
  );
  const shareOf = (c: ContributionRow) =>
    c.jobId === null
      ? ownRowShares.get(c.id)
      : jobPayFor(c, jobSalaries)?.share;
  const unpaid = (c: ContributionRow) => 1 - (shareOf(c) ?? 1);
  const overChecks = (all: Map<number, number>, reg: Map<number, number>) =>
    new Map(
      rows.map((c) => [c.id, all.get(c.id)! - reg.get(c.id)! * unpaid(c)]),
    );
  return {
    ...full,
    annualById: overChecks(full.annualById, regular.annualById),
    salaryById: overChecks(full.salaryById, regular.salaryById),
  };
}
