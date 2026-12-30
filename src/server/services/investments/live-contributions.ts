/**
 * Money put away so far this year, live: each tracked account's record and what its feeds sent
 * since, then the plan from the day that is known through to today (money-so-far.ts), and what each
 * contribution linked to no account has. Read by Contributions, the Dashboard and the chat.
 */
import { addDays } from "@/lib/utils/date";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { roundToCents, sumBy } from "@/lib/utils/math";
import {
  checkLatestContribution,
  type LatestContribution,
} from "@/lib/pure/investments/deposit-check";
import {
  RECENT_ACTIVITY_DAYS,
  sentTransactions,
} from "@/lib/pure/sync/simplefin-feeds";
import { plannedSince, setupDay } from "@/lib/pure/investments/planned-since";
import {
  type AccountMoney,
  accountTotal,
  addMoney,
  hasMoney,
  NOTHING,
} from "@/lib/pure/contributions/account-money-shares";
import {
  type MoneySoFar,
  unlinkedSoFar,
} from "@/lib/pure/contributions/money-so-far";
import { switchedOffRows } from "@/lib/pure/contributions/switched-off-rows";
import type { PaceAccountInput } from "@/lib/pure/savings/savings-pace";
import { yearlyAmountsLeft } from "@/lib/pure/contributions/yearly-amounts-left";
import {
  listTrackedAccounts,
  loadTrackedAccountNames,
} from "@/server/data/account-names";
import { getActiveContributionAccountsByType } from "@/server/data/contribution-accounts";
import { listJobs } from "@/server/data/people";
import type { Reads } from "@/server/data/request-scope";
import {
  loadClassifiedTransactions,
  loadFeedContext,
} from "@/server/data/investments";
import { loadPlansOn, loadRecordMoney } from "./fill-suggestions";
import type { DbOrTx } from "@/lib/db";

type LiveContribution = {
  performanceAccountId: number;
  label: string;
  /** In Performance, and seen by its feeds since. */
  recorded: AccountMoney;
  /** The plan since the day `recorded` is known through. */
  estimated: AccountMoney;
  /** The latest contribution vs today's setup (null: no transactions to check). */
  latest: LatestContribution | null;
  plan: { yearly: number; remaining: number } | null;
  /** A contribution paid into it this year: AccountContributionMix's, or one switched off since. */
  paidThisYear: boolean;
};

type LiveMoney = {
  accounts: LiveContribution[];
  /** What each contribution linked to no tracked account has so far, by contribution. */
  unlinked: Map<number, MoneySoFar>;
  /** The day each account's latest contribution arrived. */
  contributedThrough: ReadonlyMap<number, string>;
};

/** `seesFeeds`: the viewer holds the portfolio permission (loadRecordMoney). Read once a request for
 *  the page and its limits (loadKnownYear). */
export const loadLiveContributions = (
  db: DbOrTx,
  asOf: Date,
  reads: Reads,
  seesFeeds: boolean,
): Promise<LiveMoney> =>
  reads.share(`live-contributions:${calendarDateOf(asOf)}:${seesFeeds}`, () =>
    readLiveContributions(db, asOf, reads, seesFeeds),
  );

async function readLiveContributions(
  db: DbOrTx,
  asOf: Date,
  reads: Reads,
  seesFeeds: boolean,
): Promise<LiveMoney> {
  const today = calendarDateOf(asOf);
  const year = Number(today.slice(0, 4));
  const recentSince = addDays(today, -RECENT_ACTIVITY_DAYS);
  const [records, names, tracked, context, recent, contributions, jobs] =
    await Promise.all([
      loadRecordMoney(db, year, asOf, reads, seesFeeds),
      loadTrackedAccountNames(reads),
      listTrackedAccounts(reads),
      reads.load(loadFeedContext),
      loadClassifiedTransactions(db, reads, { since: recentSince }),
      getActiveContributionAccountsByType(reads, asOf),
      reads.load(listJobs),
    ]);
  const { plan, rows, contributedThrough } = records;
  const { everyRow, closed, unknown } = contributions;
  const on = new Set([
    ...plan.parts.map((p) => p.contribId),
    ...[...closed, ...unknown].map((r) => r.id),
  ]);
  const switchedOff = new Set(
    switchedOffRows(everyRow, on, jobs, year).map(
      (r) => r.performanceAccountId,
    ),
  );

  /** The latest contribution against the setup: only a feed that sends transactions shows it. */
  const latestOf = (id: number, expected: number) => {
    const feedIds = context.feeds
      .filter((f) => f.performanceAccountId === id)
      .map((f) => f.id);
    if (
      !seesFeeds ||
      !sentTransactions(feedIds, context.lastTransactionDay, recentSince)
    )
      return null;
    const deposits = recent.filter(
      (r) =>
        feedIds.includes(r.simplefinAccountId) &&
        r.kind === "contribution" &&
        !r.pending &&
        !r.voided,
    );
    const { verdict, latest } = checkLatestContribution(deposits, expected);
    return { verdict, deposit: latest, expected: roundToCents(expected) };
  };

  const accounts = [
    ...Map.groupBy(rows, (r) => r.row.performanceAccountId),
  ].map(([id, mine]) => {
    const recorded = mine.reduce(
      (sum, { row, suggestion: { added } }) => ({
        contributions:
          sum.contributions +
          row.totalContributions -
          row.employerContributions +
          added.employee,
        employerMatch:
          sum.employerMatch + row.employerContributions + added.employer,
      }),
      NOTHING,
    );
    const estimated = mine.reduce(
      (sum, r) => addMoney(sum, r.planned),
      NOTHING,
    );
    const m = plan.accounts.get(id);
    const left = m
      ? [
          ...yearlyAmountsLeft(m.yearPlans, addMoney(recorded, estimated), {
            day: today,
            isRecorded: hasMoney(recorded),
          }).values(),
        ]
      : [];
    return {
      performanceAccountId: id,
      label: names.get(id) ?? "",
      recorded,
      estimated,
      latest: m ? latestOf(id, m.perContribution) : null,
      plan: m
        ? {
            yearly:
              m.employeePreTax + m.employeeRoth + m.employeeOther + m.employer,
            remaining: m.remainingThisYear + sumBy(left, accountTotal),
          }
        : null,
      paidThisYear: m?.paidThisYear ?? switchedOff.has(id),
    };
  });

  const lastYearEnd = `${year - 1}-12-31`;
  const newYear = setupDay(lastYearEnd, today);
  const plansOn = await loadPlansOn(db, [newYear, today], year, reads);
  const open = tracked.filter((a) => a.isActive);
  const unlinkedParts = (day: string) =>
    plansOn(day).filter((p) => p.performanceAccountId === null);
  const partOf = new Map(
    [...unlinkedParts(newYear), ...unlinkedParts(today)].map((p) => [
      p.contribId,
      p,
    ]),
  );
  const unlinked = new Map(
    [...partOf].map(([id, part]) => {
      const own = (day: string) =>
        unlinkedParts(day).filter((p) => p.contribId === id);
      const planned = plannedSince(
        own(newYear),
        own(today),
        lastYearEnd,
        today,
      );
      return [id, unlinkedSoFar(part, planned, open)];
    }),
  );
  return { accounts, unlinked, contributedThrough };
}

/** The pace view of one account (lib/pure/savings/savings-pace). */
export function toPaceInput(c: LiveContribution): PaceAccountInput {
  const { recorded, estimated, ...account } = c;
  return {
    ...account,
    recorded: accountTotal(recorded),
    estimated: accountTotal(estimated),
  };
}
