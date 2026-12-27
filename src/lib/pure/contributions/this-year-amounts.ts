/** A contribution row's money over the checks a job pays in the tax year (the cap pass's input). */
import { getLimitGroup } from "@/lib/config/account-types";
import type { CapPerson } from "./contribution-caps.types";
import {
  type ContributionRow,
  type JobRef,
  type JobSalaryRef,
  jobPayFor,
} from "./contribution-rows";
import { contributionRowAmounts } from "./row-amounts";

/** A job's pay for the cap pass: `limitPay` for IRA and 415(c) (absent: `totalComp`), the `share` of a
 *  year's regular checks it pays (absent: all), `salaryShare` of its salary on every check (absent:
 *  `share`), the `regularPart` of its checks that aren't an extra payday, and whether it `ended`. */
export type CapJobPay = JobSalaryRef & {
  totalComp?: number;
  limitPay?: number;
  share?: number;
  salaryShare?: number;
  regularPart?: number;
  ended?: true;
};

/** A person as the cap pass reads them: its wages come from the jobs' pay. */
export type CapPassPerson = Omit<CapPerson, "wages">;

/** The jobs a row's money runs on and their pay. `rowShares`: by row id, the share of a year's checks
 *  a row takes when not its job's (no job of its own: absent = a whole year; an extra payday adds to
 *  it). */
export type RowChecks = {
  activeJobs: readonly JobRef[];
  jobSalaries: readonly CapJobPay[];
  rowShares?: ReadonlyMap<number, number>;
};

/** The same rows' checks without the extra payday (`regularPart`); null when no job has one. */
export function withoutExtraCheck<C extends RowChecks>(
  rows: readonly ContributionRow[],
  ctx: C,
): C | null {
  const { jobSalaries, rowShares = new Map<number, number>() } = ctx;
  if (!jobSalaries.some((js) => js.regularPart)) return null;
  const own = rows.filter((r) => r.jobId !== null);
  const partOf = new Map(
    own.map((r) => [r.id, jobPayFor(r, jobSalaries)?.regularPart]),
  );
  return {
    ...ctx,
    rowShares: new Map(
      [...rowShares].map(([id, share]) => [id, share * (partOf.get(id) ?? 1)]),
    ),
    jobSalaries: jobSalaries.map((js) => ({
      ...js,
      salaryShare: (js.salaryShare ?? js.share ?? 1) * (js.regularPart ?? 1),
    })),
  };
}

/**
 * contributionRowAmounts over each job's `share` of a year's regular checks, for a row's regular-check
 * money and its match's pay (`salaryShare` for a row in no IRS limit group); bonus-check money is as
 * given (the caller leaves out a bonus the job doesn't pay).
 */
export function rowAmountsOverChecks(
  rows: readonly ContributionRow[],
  { activeJobs, jobSalaries, rowShares = new Map() }: RowChecks,
) {
  const full = contributionRowAmounts(rows, activeJobs, jobSalaries);
  const shares = [
    ...jobSalaries.flatMap((js) => [js.share, js.salaryShare]),
    ...rowShares.values(),
  ];
  if (shares.every((share) => (share ?? 1) === 1)) return full;
  const regular = contributionRowAmounts(
    rows,
    activeJobs,
    jobSalaries.map((js) => ({ ...js, bonusGross: 0 })),
  );
  const shareOf = (c: ContributionRow) =>
    rowShares.get(c.id) ??
    (c.jobId === null ? undefined : jobPayFor(c, jobSalaries)?.share);
  const payShareOf = (c: ContributionRow) => {
    if (c.jobId === null || getLimitGroup(c.accountType)) return shareOf(c);
    const pay = jobPayFor(c, jobSalaries);
    return pay?.salaryShare ?? pay?.share;
  };
  const overChecks = (
    all: Map<number, number>,
    reg: Map<number, number>,
    of: typeof shareOf,
  ) =>
    new Map(
      rows.map((c) => {
        const unpaid = 1 - (of(c) ?? 1);
        return [c.id, all.get(c.id)! - reg.get(c.id)! * unpaid];
      }),
    );
  return {
    ...full,
    annualById: overChecks(full.annualById, regular.annualById, shareOf),
    salaryById: overChecks(full.salaryById, regular.salaryById, payShareOf),
  };
}
