import type { ContributionMethod } from "@/lib/config/enum-values";
import { jobChecksLeft } from "@/lib/pure/paycheck/job-last-check";
import { computeValue } from "@/lib/pure/contributions/contribution-caps";
import { computeAnnualContribution } from "@/lib/pure/contributions/contribution-amount";
import type { PayCalendarDay } from "@/lib/utils/date";
import {
  accountMoneyShares,
  type AccountMoney,
  type PayingRow,
} from "./account-money-shares";
import type { CapJob, JobYearPay } from "./job-year-pay";
import { rowCard } from "./row-pay";

type Row = Parameters<typeof rowCard>[0] &
  Parameters<typeof computeValue>[0] & {
    id: number;
    isActive: boolean;
    performanceAccountId: number | null;
    contributionMethod: ContributionMethod;
  };

/** Split YTD actuals among contributions sharing a performance account by each one's expected
 *  YTD: its yearly amount on its job's pay (`jobPay`, the cap pass's), over the checks the job
 *  has paid this year, the last one on or before its last day (jobChecksLeft). */
export function splitYtdActuals(
  effectiveContributions: readonly Row[],
  effectiveJobs: readonly CapJob[],
  jobPay: readonly Pick<JobYearPay, "job" | "salary">[],
  asOfDate: PayCalendarDay,
  perfActualMap: ReadonlyMap<number, AccountMoney>,
) {
  const salaryByJob = new Map(jobPay.map((js) => [js.job.id, js.salary]));

  function expectedYtdOf(c: Row) {
    const job = effectiveJobs.find((j) => j.id === c.jobId);
    // No job, or one with no entry in the active Salary Profile: nothing expected.
    if (!job?.payPeriod) return 0;
    const { paid, periods } = jobChecksLeft(job, job.payPeriod, asOfDate);
    const annual = computeAnnualContribution(
      c.contributionMethod,
      computeValue(c),
      salaryByJob.get(job.id)!,
      periods,
    );
    return annual * (paid / periods);
  }

  // Each row's expected YTD, by the account it pays into.
  const byPerfId = new Map<number, PayingRow[]>();
  for (const c of effectiveContributions) {
    if (!c.isActive || c.performanceAccountId == null) continue;
    // A job not held this year (ended before it, starts after it, a what-if) paid in nothing.
    if (c.jobId !== null && !salaryByJob.has(c.jobId)) continue;
    const arr = byPerfId.get(c.performanceAccountId) ?? [];
    const onCard = rowCard(c, effectiveJobs, asOfDate);
    arr.push({ contribId: c.id, expectedYtd: expectedYtdOf(c), ...onCard });
    byPerfId.set(c.performanceAccountId, arr);
  }

  const contributionActualMap = new Map<number, AccountMoney>();
  const jobOf = new Map(effectiveContributions.map((c) => [c.id, c.jobId]));
  const noJobs = () => new Set<number | null>();
  /** The jobs with a row whose share is on a person's card, and on a joint one. */
  const jobsOnCards = { person: noJobs(), joint: noJobs() };
  for (const [perfId, rows] of byPerfId) {
    const actual = perfActualMap.get(perfId);
    if (!actual) continue;
    const { shares, onCards } = accountMoneyShares(actual, rows);
    for (const [contribId, share] of shares)
      contributionActualMap.set(contribId, share);
    for (const [contribId, card] of onCards)
      jobsOnCards[card].add(jobOf.get(contribId) ?? null);
  }
  return { contributionActualMap, jobsOnCards };
}
