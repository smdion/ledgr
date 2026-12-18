import type {
  AccountOwnership,
  ContributionMethod,
} from "@/lib/config/enum-values";
import type { SalaryEntry } from "@/lib/db/shapes/salary-entry-defaults";
import {
  type SalaryActiveMap,
  type SalaryProfileActiveMap,
  thisYearJobPay,
} from "@/lib/pure/household/compensation";
import { findActiveJob, whatIfForJob } from "@/lib/pure/household/profiles";
import { getPeriodsPerYear } from "@/lib/config/pay-periods";
import { checksPaidYtd } from "@/lib/pure/paycheck/pay-periods-in-year";
import { computeValue } from "@/lib/pure/contributions/contribution-caps";
import { computeAnnualContribution } from "@/lib/pure/contributions/contribution-amount";
import type { PayCalendarDay } from "@/lib/utils/date";
import {
  accountMoneyShares,
  type AccountMoney,
  type PayingRow,
} from "./account-money-shares";
import { isHouseholdJointRow, isOnPersonCards } from "./row-pay";

/** Split YTD actuals among contributions sharing a performance account by each one's expected
 *  YTD: salary × pct × the job's elapsed pay-period fraction (flat salary per Salary Profile). */
export function splitYtdActuals(
  effectiveContributions: readonly {
    id: number;
    isActive: boolean;
    jobId: number | null;
    personId: number | null;
    ownership: AccountOwnership;
    performanceAccountId: number | null;
    contributionMethod: ContributionMethod;
    contributionValue: string | number;
    cappedValue?: number;
  }[],
  effectiveJobs: readonly {
    id: number;
    personId: number;
    payPeriod: SalaryEntry["payPeriod"] | undefined;
    anchorPayDate: SalaryEntry["anchorPayDate"] | undefined;
    startDate: string;
    endDate: string | null;
    isSpeculative: boolean;
  }[],
  salaryProfileActiveMap: SalaryProfileActiveMap,
  effectiveSalaryMap: SalaryActiveMap,
  asOfDate: PayCalendarDay,
  perfActualMap: ReadonlyMap<number, AccountMoney>,
) {
  const activeContributions = effectiveContributions.filter((c) => c.isActive);

  // Each job's salary and checks paid so far, for the proportional split.
  const jobCache = new Map<
    number,
    { salary: number; periodsPerYear: number; periodsElapsed: number }
  >();
  for (const c of activeContributions) {
    if (c.performanceAccountId == null || !c.jobId) continue;
    if (jobCache.has(c.jobId)) continue;
    const job = effectiveJobs.find((j) => j.id === c.jobId);
    // No entry for this job in the active Salary Profile — same
    // "nothing to resolve" state as no job at all (the fallback below).
    if (!job || job.payPeriod == null) continue;
    // A What-If salary is the person's current job's only (whatIfForJob).
    const { salary } = thisYearJobPay(
      job,
      salaryProfileActiveMap,
      whatIfForJob(job, effectiveJobs, asOfDate, effectiveSalaryMap),
      asOfDate.getFullYear(),
    );
    const periodsPerYear = getPeriodsPerYear(job.payPeriod);
    // Expected YTD counts the checks this job has paid — none before
    // a start this year.
    const periodsElapsed = checksPaidYtd(
      asOfDate,
      job.payPeriod,
      job.anchorPayDate,
      periodsPerYear,
      job.startDate,
    );
    jobCache.set(c.jobId, { salary, periodsPerYear, periodsElapsed });
  }

  // The people with cards: those with a current job that has pay.
  const earners = [...new Set(effectiveJobs.map((j) => j.personId))].flatMap(
    (personId) => {
      const job = findActiveJob(effectiveJobs, personId, asOfDate);
      return job?.payPeriod == null ? [] : [{ personId, jobId: job.id }];
    },
  );
  const cardOf = (c: (typeof activeContributions)[number]) => {
    if (isHouseholdJointRow(c)) return "joint";
    return earners.some((e) => isOnPersonCards(c, e.personId, e.jobId))
      ? "person"
      : null;
  };

  // Each row's expected YTD, by the account it pays into.
  const byPerfId = new Map<number, PayingRow[]>();
  for (const c of activeContributions) {
    if (c.performanceAccountId == null) continue;
    const jd = c.jobId ? jobCache.get(c.jobId) : null;
    // No job it can resolve: no checks paid, nothing expected.
    const expectedYtd = jd
      ? computeAnnualContribution(
          c.contributionMethod,
          computeValue(c),
          jd.salary,
          jd.periodsPerYear,
        ) *
        (jd.periodsElapsed / jd.periodsPerYear)
      : 0;
    const arr = byPerfId.get(c.performanceAccountId) ?? [];
    arr.push({ contribId: c.id, expectedYtd, card: cardOf(c) });
    byPerfId.set(c.performanceAccountId, arr);
  }

  const contributionActualMap = new Map<number, AccountMoney>();
  for (const [perfId, rows] of byPerfId) {
    const actual = perfActualMap.get(perfId);
    if (!actual) continue;
    for (const [contribId, share] of accountMoneyShares(actual, rows))
      contributionActualMap.set(contribId, share);
  }

  return { contributionActualMap };
}
