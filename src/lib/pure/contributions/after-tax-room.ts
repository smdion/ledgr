/** What each employer's plan can still take as after-tax money this year (the "mega backdoor"). */
import { roundToCents, sumBy } from "@/lib/utils/math";
import { toNumber } from "@/lib/utils/numbers";
import { requireLimit } from "@/lib/pure/tax/tax-limits";
import { additionsKeys, jobPay } from "./annual-additions";
import type { CapPassRow } from "./cap-pass";
import type { CapJobPay } from "./this-year-amounts";
import type { RowYearMoney } from "./year-money";
import { isHouseholdJointRow, type JobRef, rowPaySchedule } from "./row-pay";

/** Room left, money over, and the limit both are read against: 415(c)'s, at most the year's pay.
 *  All null when the pay isn't known. */
type PlanRoom =
  | { room: number; over: number; limit: number }
  | { room: null; over: null; limit: null };

/** One person's plan at one employer. `afterTax` is the money entered for this tax year; null: none
 *  is entered, and the room counts none. A plan row with no job has no employer to enter it at. */
export type AfterTaxPlan = {
  personId: number;
  jobId: number | null;
  employer: string | null;
  afterTax: number | null;
} & PlanRoom;

/** A plan's year: its deferrals (catch-up included), employer money and after-tax money. */
type PlanMoney = {
  accountType: CapPassRow["accountType"];
  /** The employer's pay this year; 0 reads as not known (a job with no salary entry has 0). */
  pay: number | null;
  deferrals: number;
  employer: number;
  afterTax: number | null;
};

/** min(415(c), pay) less the plan's annual additions (415(c)(2)), at most the pay left: deferrals up
 *  to the 402(g) base (catch-up isn't one, 414(v)(3)(A)), employer money and after-tax money. Money
 *  over is at most the after-tax money, which goes back first (Rev. Proc. 2021-30 § 6.06(2)). */
export function afterTaxRoom(
  { accountType, pay, deferrals, employer, afterTax }: PlanMoney,
  limits: Readonly<Record<string, number>>,
): PlanRoom {
  const keys = additionsKeys(accountType);
  if (!keys || !pay) return { room: null, over: null, limit: null };
  const base = requireLimit(limits, keys.base);
  const limit = Math.min(requireLimit(limits, keys.totalAdditions), pay);
  const entered = afterTax === null ? 0 : afterTax; // the room counts none when none is entered
  const left = roundToCents(
    limit - Math.min(deferrals, base) - employer - entered,
  );
  // Catch-up is outside the limit, but it comes out of the same pay.
  const payLeft = roundToCents(pay - deferrals - entered);
  return {
    room: Math.max(0, Math.min(left, payLeft)),
    over: Math.min(entered, Math.max(0, -left)),
    limit,
  };
}

/** The after-tax money stored on a job, with its tax year. */
export type JobAfterTax = {
  afterTaxContributionAmount: string | null;
  afterTaxContributionYear: number | null;
};

/** A job as a plan's employer. */
type PlanJob = JobRef & JobAfterTax & { employerName: string };

/** The after-tax money entered for `taxYear`: an amount stored for another year isn't this one's. */
export const enteredFor = (job: Partial<JobAfterTax>, taxYear: number) =>
  job.afterTaxContributionYear === taxYear &&
  job.afterTaxContributionAmount != null
    ? toNumber(job.afterTaxContributionAmount)
    : null;

/** Each person's plans at the jobs they hold now (`jobs`), on the cap pass's year: 415(c) is per
 *  employer. A row with no job counts at its person's job, as its pay does (rowPaySchedule). */
export function afterTaxPlans(
  year: {
    rows: readonly (CapPassRow & Parameters<typeof rowPaySchedule>[0])[];
    jobPay: readonly CapJobPay[];
  },
  yearMoney: ReadonlyMap<number, RowYearMoney>,
  jobs: readonly PlanJob[],
  limits: Readonly<Record<string, number>>,
  taxYear: number,
): AfterTaxPlan[] {
  type Plan = { personId: number; job?: PlanJob; rows: CapPassRow[] };
  const plans = new Map<string, Plan>();
  for (const row of year.rows) {
    if (!additionsKeys(row.accountType) || isHouseholdJointRow(row)) continue;
    const { job } = rowPaySchedule(row, jobs);
    const personId = job ? job.personId : row.personId;
    // A job not held now takes no more after-tax money.
    if (personId === null || (row.jobId !== null && !job)) continue;
    const at = `${personId}:${job?.id}`;
    const plan = plans.get(at) ?? { personId, job, rows: [] };
    plan.rows.push(row);
    plans.set(at, plan);
  }
  return [...plans.values()].map(({ personId, job, rows }) => {
    const money = (of: (m: RowYearMoney) => number) =>
      sumBy(rows, (r) => of(yearMoney.get(r.id)!));
    const pay = year.jobPay.find((js) => js.job.id === job?.id);
    const afterTax = job ? enteredFor(job, taxYear) : null;
    return {
      personId,
      jobId: job ? job.id : null,
      employer: job ? job.employerName : null,
      afterTax,
      ...afterTaxRoom(
        {
          accountType: rows[0]!.accountType,
          pay: pay ? jobPay(pay) : null,
          deferrals: money((m) => m.employee),
          employer: money((m) => m.match),
          afterTax,
        },
        limits,
      ),
    };
  });
}
