/** Each contribution's money so far this year, shared out of what its account holds. */
import type { ContributionMethod } from "@/lib/config/enum-values";
import { computeAnnualContribution } from "@/lib/pure/contributions/contribution-amount";
import type { PayCalendarDay } from "@/lib/utils/date";
import { toNumber } from "@/lib/utils/numbers";
import {
  accountMoneyShares,
  type AccountMoney,
  hasMoney,
  NOTHING,
  type PayingRow,
  type ShownCard,
} from "./account-money-shares";
import type { CapJob, JobYearPay } from "./job-year-pay";
import { type MoneySoFar, markedSoFar, NOT_RECORDED } from "./money-so-far";
import { rowCard } from "./row-pay";
import { rowChecksLeft } from "./row-checks";

type Row = Parameters<typeof rowCard>[0] &
  Parameters<typeof rowChecksLeft>[0] & {
    contributionValue: string | number | null;
    id: number;
    isActive: boolean;
    performanceAccountId: number | null;
    contributionMethod: ContributionMethod;
  };

/** A contribution switched off, and whose it was (switchedOffRows). */
type SwitchedOff = {
  id: number;
  jobId: number | null;
  performanceAccountId: number | null;
  paidBy: number;
};

/** What the year's money so far is known by: each tracked account's, and each contribution's linked
 *  to none (loadLiveContributions). */
export type KnownMoney = {
  accounts: ReadonlyMap<
    number,
    { money: AccountMoney; estimated: AccountMoney }
  >;
  unlinked: ReadonlyMap<number, MoneySoFar>;
};

/**
 * Each active contribution's money so far, and each switched-off one's. An account's money is split
 * among the contributions that pay into it by each one's expected year to date: its year on its
 * job's pay (`jobPay`, the cap pass's) by the checks paid (rowChecksLeft). The rate as entered, never
 * the capped one: that is for the checks to come, and at the limit it is 0 for every contribution.
 * `known` null: none is counted (a year that hasn't begun, or a full year at today's rate).
 */
export function splitYtdActuals(
  effectiveContributions: readonly Row[],
  switchedOff: readonly SwitchedOff[],
  effectiveJobs: readonly CapJob[],
  jobPay: readonly Pick<JobYearPay, "job" | "salary">[],
  asOfDate: PayCalendarDay,
  known: KnownMoney | null,
) {
  const salaryByJob = new Map(jobPay.map((js) => [js.job.id, js.salary]));

  function expectedYtdOf(c: Row) {
    const job = effectiveJobs.find((j) => j.id === c.jobId);
    // No job, or one with no entry in the active Salary Profile: nothing expected.
    if (!job?.payPeriod) return 0;
    const { paid, periods } = rowChecksLeft(c, job, job.payPeriod, asOfDate);
    const annual = computeAnnualContribution(
      c.contributionMethod,
      toNumber(c.contributionValue),
      salaryByJob.get(job.id)!,
      periods,
    );
    return annual * (paid / periods);
  }

  const soFar = new Map<number, MoneySoFar>();
  const noJobs = () => new Set<number | null>();
  /** The jobs with a row whose share is on a person's card, and on a joint one. */
  const jobsOnCards = { person: noJobs(), joint: noJobs() };
  // Each row's expected YTD, by the account it pays into.
  const byAccount = new Map<number, PayingRow[]>();
  const paysInto = (accountId: number, row: PayingRow) =>
    byAccount.set(accountId, [...(byAccount.get(accountId) ?? []), row]);

  for (const c of effectiveContributions) {
    if (!c.isActive) continue;
    // A job not held this year (ended before it, starts after it, a what-if) paid in nothing, and
    // no contribution has in a year that hasn't begun.
    if (!known || (c.jobId !== null && !salaryByJob.has(c.jobId))) {
      soFar.set(c.id, markedSoFar(NOTHING, NOTHING));
      continue;
    }
    const onCard = rowCard(c, effectiveJobs, asOfDate);
    if (c.performanceAccountId !== null) {
      // No day says a once-a-year amount is in: with no money in its account, it isn't recorded.
      const onceAYear = c.contributionMethod === "fixed_annual";
      soFar.set(c.id, onceAYear ? NOT_RECORDED : markedSoFar(NOTHING, NOTHING));
      const expectedYtd = expectedYtdOf(c);
      paysInto(c.performanceAccountId, {
        contribId: c.id,
        expectedYtd,
        ...onCard,
      });
      continue;
    }
    // One no loader knows (added on the What-If tab) is recorded nowhere.
    const money = known.unlinked.get(c.id) ?? NOT_RECORDED;
    soFar.set(c.id, money);
    // An ended job's money is on a line of its own on that person's cards.
    const card: ShownCard | null =
      onCard.card ?? (onCard.personId === null ? null : "person");
    if (card !== null && hasMoney(money)) jobsOnCards[card].add(c.jobId);
  }
  for (const { id, performanceAccountId, paidBy } of switchedOff)
    if (performanceAccountId !== null)
      paysInto(performanceAccountId, {
        contribId: id,
        expectedYtd: 0,
        card: "person",
        personId: paidBy,
      });

  const jobOf = new Map(
    [...effectiveContributions, ...switchedOff].map((c) => [c.id, c.jobId]),
  );
  for (const [accountId, rows] of byAccount) {
    const account = known?.accounts.get(accountId);
    if (!account) continue;
    const { shares, onCards } = accountMoneyShares(account.money, rows);
    for (const [contribId, share] of shares)
      soFar.set(contribId, markedSoFar(share, account.estimated));
    for (const [contribId, card] of onCards)
      jobsOnCards[card].add(jobOf.get(contribId) ?? null);
  }
  return { soFar, jobsOnCards };
}
