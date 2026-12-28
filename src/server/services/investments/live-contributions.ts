/**
 * Money put away so far this year per tracked account, live: Performance, SimpleFIN since the
 * last fill (or the paycheck estimate), and the plan from the day that is known through to today.
 * Read by the Contributions page's Actual YTD / Year-End Estimate views and per-account status.
 */
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { addDays, payCalendarDayOf } from "@/lib/utils/date";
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
import type { PaceAccountInput } from "@/lib/pure/savings/savings-pace";
import { yearlyAmountsLeft } from "@/lib/pure/contributions/yearly-amounts-left";
import { loadStoredStamp } from "@/lib/db/stored-setting";
import { loadContributionMix } from "@/server/services/contributions/contribution-mix";
import { loadTrackedAccountNames } from "@/server/data/account-names";
import type { Reads } from "@/server/data/request-scope";
import { toNumber } from "@/lib/utils/numbers";
import {
  loadClassifiedTransactions,
  loadFeedContext,
} from "@/server/data/investments";
import { loadPerformanceSuggestions } from "./fill-suggestions";
import type { Db } from "@/lib/db";

type LiveContribution = {
  performanceAccountId: number;
  label: string;
  /** Its Performance rows this year are all inactive: no feed or estimate fills it, so only the
   *  plan since the last update (`unposted`) is added to the recorded money. */
  recordedOnly: boolean;
  recorded: { employee: number; employer: number };
  /** Seen since the last fill (or estimated from the paycheck setup). */
  pending: { employee: number; employer: number };
  pendingEstimated: boolean;
  /** The plan between the day its money is known through (`knownThrough`) and today. */
  unposted: { employee: number; employer: number };
  /** The latest contribution vs today's setup (null: no transactions to check). */
  latest: LatestContribution | null;
  /** The day the latest contribution actually arrived (null: none seen). */
  latestContributionDay: string | null;
  plan: { yearly: number; remaining: number } | null;
  /** AccountContributionMix's: false when no contribution pays into it. */
  paidThisYear: boolean;
};

/**
 * The day before today each account's money is known through (none: through today). A feed that
 * sent transactions this year: its latest posted one. A `recordedOnly` account: the last
 * Performance update, in whatever year.
 */
async function knownThrough(
  db: Db,
  today: string,
  /** The planned accounts whose Performance rows this year are all inactive. */
  recordedOnly: readonly number[],
  context: Awaited<ReturnType<typeof loadFeedContext>>,
): Promise<Map<number, string>> {
  const through = new Map<number, string>();
  const newYear = `${today.slice(0, 4)}-01-01`;
  for (const f of context.feeds) {
    const day = context.lastTransactionDay.get(f.id);
    const latest = through.get(f.performanceAccountId) ?? newYear;
    if (day && day < today && day >= latest)
      through.set(f.performanceAccountId, day);
  }
  if (recordedOnly.length === 0) return through;
  const stamp = await loadStoredStamp(db, "performance_last_updated");
  const updated = stamp ? calendarDateOf(new Date(stamp)) : today;
  for (const id of recordedOnly) {
    if (updated < today) through.set(id, updated);
    else through.delete(id);
  }
  return through;
}

export async function loadLiveContributions(
  db: Db,
  asOf: Date,
  reads: Reads,
): Promise<LiveContribution[]> {
  const today = calendarDateOf(asOf);
  const year = Number(today.slice(0, 4));
  const recentSince = addDays(today, -RECENT_ACTIVITY_DAYS);
  const [rows, pending, names, context, recent] = await Promise.all([
    db
      .select({
        performanceAccountId: schema.accountPerformance.performanceAccountId,
        totalContributions: schema.accountPerformance.totalContributions,
        employerContributions: schema.accountPerformance.employerContributions,
        isActive: schema.accountPerformance.isActive,
      })
      .from(schema.accountPerformance)
      .where(eq(schema.accountPerformance.year, year)),
    loadPerformanceSuggestions(db, year, asOf, reads),
    loadTrackedAccountNames(reads),
    loadFeedContext(db),
    loadClassifiedTransactions(db, reads, { since: recentSince }),
  ]);
  const feedIdsOf = (id: number) =>
    context.feeds.filter((f) => f.performanceAccountId === id).map((f) => f.id);
  const contributionsOf = (id: number) => {
    const ids = feedIdsOf(id);
    return recent.filter(
      (r) =>
        ids.includes(r.simplefinAccountId) &&
        r.posted >= recentSince &&
        r.kind === "contribution" &&
        !r.pending &&
        !r.voided,
    );
  };
  const active = new Set(
    rows.filter((r) => r.isActive).map((r) => r.performanceAccountId),
  );
  const recordedOnly = new Set(
    rows.map((r) => r.performanceAccountId).filter((id) => !active.has(id)),
  );
  // The day each account's latest contribution actually arrived: a month whose contribution is in
  // counts as done (see monthsDoneYtd), so the rest of the year isn't counted from it again. A
  // `recordedOnly` account adds no feed money, so its feed marks no month done.
  const contributedThrough = new Map<number, string>();
  for (const id of new Set(context.feeds.map((f) => f.performanceAccountId))) {
    if (recordedOnly.has(id)) continue;
    const latest = checkLatestContribution(contributionsOf(id), 0).latest;
    if (latest) contributedThrough.set(id, latest.day);
  }
  const mix = await loadContributionMix(
    db,
    payCalendarDayOf(today),
    contributedThrough,
    year,
    reads,
  );
  const through = await knownThrough(
    db,
    today,
    [...recordedOnly].filter((id) => mix.has(id)),
    context,
  );
  const setupDays = [...through.values()].map((day) => setupDay(day, today));
  const mixAt = new Map(
    await Promise.all(
      [...new Set(setupDays)].map(
        async (day) =>
          [
            day,
            await loadContributionMix(
              db,
              payCalendarDayOf(day),
              contributedThrough,
              year,
              reads,
            ),
          ] as const,
      ),
    ),
  );
  const ids = new Set([...active, ...mix.keys()]);
  return [...ids].map((id) => {
    const mine = pending.filter((p) => p.performanceAccountId === id);
    const m = mix.get(id);
    const yearly = m
      ? m.employeePreTax + m.employeeRoth + m.employeeOther + m.employer
      : 0;
    const estimated = mine.some((p) => p.estimate !== null);
    const known = through.get(id);
    const mineRows = rows.filter((r) => r.performanceAccountId === id);
    // A paycheck estimate already runs to today: nothing in between.
    const unposted =
      m && known && !estimated
        ? plannedSince(
            mixAt.get(setupDay(known, today))?.get(id),
            m,
            known,
            today,
          )
        : 0;
    const employerShare = yearly > 0 ? m!.employer / yearly : 0;
    const feedIds = feedIdsOf(id);
    const recordedTotal = mineRows.reduce(
      (t, r) => t + toNumber(r.totalContributions),
      0,
    );
    const recordedEmployer = mineRows.reduce(
      (t, r) => t + toNumber(r.employerContributions),
      0,
    );
    const money = {
      recorded: {
        employee: roundToCents(recordedTotal - recordedEmployer),
        employer: roundToCents(recordedEmployer),
      },
      pending: {
        employee: roundToCents(mine.reduce((t, p) => t + p.added.employee, 0)),
        employer: roundToCents(mine.reduce((t, p) => t + p.added.employer, 0)),
      },
      unposted: {
        employee: roundToCents(unposted * (1 - employerShare)),
        employer: roundToCents(unposted * employerShare),
      },
    };
    const remaining = m
      ? m.remainingThisYear +
        sumBy(
          [...yearlyAmountsLeft(m.yearPlans, liveYearToDate(money)).values()],
          (left) => left.contributions + left.employerMatch,
        )
      : 0;
    return {
      performanceAccountId: id,
      label: names.get(id) ?? "",
      recordedOnly: recordedOnly.has(id),
      ...money,
      pendingEstimated: estimated,
      // Only a feed that sends transactions can show the latest deposit.
      latest:
        m && sentTransactions(feedIds, context.lastTransactionDay, recentSince)
          ? (() => {
              const check = checkLatestContribution(
                contributionsOf(id),
                m.perContribution,
              );
              return {
                verdict: check.verdict,
                deposit: check.latest,
                expected: roundToCents(m.perContribution),
              };
            })()
          : null,
      latestContributionDay: contributedThrough.get(id) ?? null,
      plan: m ? { yearly, remaining } : null,
      paidThisYear: m !== undefined && m.paidThisYear,
    };
  });
}

/** Employee and employer money in so far this year, through today (recorded + new + on its way). */
export function liveYearToDate(
  c: Pick<LiveContribution, "recorded" | "pending" | "unposted">,
): {
  contributions: number;
  employerMatch: number;
} {
  return {
    contributions: roundToCents(
      c.recorded.employee + c.pending.employee + c.unposted.employee,
    ),
    employerMatch: roundToCents(
      c.recorded.employer + c.pending.employer + c.unposted.employer,
    ),
  };
}

/** The pace view of one account (lib/pure/savings/savings-pace). */
export function toPaceInput(c: LiveContribution): PaceAccountInput {
  return {
    performanceAccountId: c.performanceAccountId,
    label: c.label,
    recorded: c.recorded.employee + c.recorded.employer,
    pending: c.pending.employee + c.pending.employer,
    pendingEstimated: c.pendingEstimated,
    unposted: c.unposted.employee + c.unposted.employer,
    latest: c.latest,
    plan: c.plan,
    paidThisYear: c.paidThisYear,
  };
}
