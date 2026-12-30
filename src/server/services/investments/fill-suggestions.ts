/** A year's Performance rows with the money seen and planned since each was recorded: what the
 *  Performance fill suggests, and the live year to date. Also the year's transactions. */
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { loadFeedCoverage } from "@/server/services/sync/simplefin/coverage";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { payCalendarDayOf } from "@/lib/utils/date";
import { mixFor } from "@/lib/pure/investments/flow-suggestions";
import {
  type FillRow,
  recordDays,
  suggestPerformanceRow,
} from "@/lib/pure/investments/fill-suggestions";
import {
  plannedSince,
  setupDay,
  type YearPart,
} from "@/lib/pure/investments/planned-since";
import {
  addMoney,
  NOTHING,
} from "@/lib/pure/contributions/account-money-shares";
import { partsOfRow } from "@/lib/pure/contributions/money-so-far";
import { checkLatestContribution } from "@/lib/pure/investments/deposit-check";
import { loadYearPlan } from "@/server/services/contributions/contribution-mix";
import { loadFillRecord } from "@/server/services/sync/fill-ledger";
import { toNumber } from "@/lib/utils/numbers";
import {
  loadClassifiedTransactions,
  loadFeedContext,
} from "@/server/data/investments";
import type { Db, DbOrTx } from "@/lib/db";
import type { Reads } from "@/server/data/request-scope";

/** The year's transactions (voided ones too, so a fill can take them back out). */
export async function loadYearRows(db: DbOrTx, year: number, reads: Reads) {
  const rows = await loadClassifiedTransactions(db, reads, {
    since: `${year}-01-01`,
    includeVoided: true,
  });
  return rows.filter((r) => r.posted <= `${year}-12-31`);
}

/** The plan's parts as set up on each of `days`, looked up by the day. */
export async function loadPlansOn(
  db: DbOrTx,
  days: Iterable<string>,
  year: number,
  reads: Reads,
  contributedThrough?: ReadonlyMap<number, string>,
): Promise<(day: string) => YearPart[]> {
  const read = async (day: string) => {
    const on = payCalendarDayOf(day);
    const plan = await loadYearPlan(db, on, contributedThrough, year, reads);
    return [day, plan.parts] as const;
  };
  const plans = new Map(await Promise.all([...new Set(days)].map(read)));
  return (day) => plans.get(day)!;
}

/** The day each account's latest contribution arrived: a month whose contribution is in counts as
 *  done (monthsDoneYtd), so the rest of the year isn't counted from it again. */
function contributedDays(
  flows: readonly FillRow[],
  accountOfFeed: ReadonlyMap<number, number>,
) {
  const deposits = Map.groupBy(
    flows.filter((f) => !f.pending && !f.voided && f.kind === "contribution"),
    (f) => accountOfFeed.get(f.simplefinAccountId),
  );
  const days = new Map<number, string>();
  for (const [id, mine] of deposits) {
    const { latest } = checkLatestContribution(mine, 0);
    if (id !== undefined && latest) days.set(id, latest.day);
  }
  return days;
}

type StoredRow = typeof schema.accountPerformance.$inferSelect;

/** A stored row's figures as numbers. */
const figuresOf = (r: StoredRow) => ({
  id: r.id,
  performanceAccountId: r.performanceAccountId,
  ownerPersonId: r.ownerPersonId,
  totalContributions: toNumber(r.totalContributions),
  employerContributions: toNumber(r.employerContributions),
  distributions: toNumber(r.distributions),
  fees: toNumber(r.fees),
  rollovers: toNumber(r.rollovers),
  figuresThrough: r.figuresThrough,
  isActive: r.isActive,
  /** The Performance form edits it. */
  isOpen: r.isActive && !r.isFinalized,
});

/** The empty record of an account the plan pays into that has no row this year yet. */
const noRecord = (
  performanceAccountId: number,
): ReturnType<typeof figuresOf> => ({
  id: -performanceAccountId,
  performanceAccountId,
  ownerPersonId: null,
  totalContributions: 0,
  employerContributions: 0,
  distributions: 0,
  fees: 0,
  rollovers: 0,
  figuresThrough: null,
  isActive: true,
  isOpen: false,
});

/**
 * Each of the year's rows with its suggestion and `planned`: the plan since the day its money is
 * known through. An account's inactive rows take no feed money, and count the plan only when none
 * of its rows is active. `seesFeeds` false, for a viewer without the portfolio permission: only the
 * transactions a saved fill counted say what day a feed's money is known through.
 */
export async function loadRecordMoney(
  db: DbOrTx,
  year: number,
  asOf: Date,
  reads: Reads,
  seesFeeds = true,
) {
  const [stored, coverage, context, ledger, yearFlows] = await Promise.all([
    db
      .select()
      .from(schema.accountPerformance)
      .where(eq(schema.accountPerformance.year, year)),
    loadFeedCoverage(db),
    reads.load(loadFeedContext),
    loadFillRecord(db, "performance", year),
    loadYearRows(db, year, reads),
  ]);
  const today = calendarDateOf(asOf);
  const yearEnd = `${year}-12-31`;
  const through = today < yearEnd ? today : yearEnd;
  const flows = seesFeeds
    ? yearFlows
    : yearFlows.filter((f) => ledger.counted[f.id] !== undefined);
  const active = new Set(
    stored.filter((r) => r.isActive).map((r) => r.performanceAccountId),
  );
  const held = new Set(stored.map((r) => r.performanceAccountId));
  const takesFeed = (id: number) => active.has(id) || !held.has(id);
  const feeds = context.feeds.filter((f) => takesFeed(f.performanceAccountId));
  const contributedThrough = contributedDays(
    flows,
    new Map(feeds.map((f) => [f.id, f.performanceAccountId])),
  );
  const plan = await loadYearPlan(
    db,
    payCalendarDayOf(through),
    contributedThrough,
    year,
    reads,
  );
  const records = [
    ...stored.map(figuresOf),
    ...[...plan.accounts.keys()].filter((id) => !held.has(id)).map(noRecord),
  ];
  const rows = records.map((row) => {
    const id = row.performanceAccountId;
    // The account's rows that share its feeds and its plan.
    const sharing = records.filter(
      (r) => r.performanceAccountId === id && (r.isActive || !takesFeed(id)),
    );
    const days = recordDays(row, {
      year,
      rowsOnAccount: sharing.length,
      feeds: row.isActive ? feeds : [],
      subs: context.subs,
      flows,
      coverage,
    });
    return { row, sharing, days };
  });

  const plansOn = await loadPlansOn(
    db,
    [through, ...rows.map((r) => setupDay(r.days.known, through))],
    year,
    reads,
    contributedThrough,
  );
  // Before a feed's first covered day, its deposits don't say which months are done.
  const uncovered = rows.flatMap(({ days: { day, uncoveredTo } }) =>
    uncoveredTo === null ? [] : [setupDay(day, uncoveredTo), uncoveredTo],
  );
  const plansBefore = await loadPlansOn(db, uncovered, year, reads);

  return {
    plan,
    contributedThrough,
    rows: rows.map(({ row, sharing, days }) => {
      const mine = (parts: readonly YearPart[]) =>
        sharing.includes(row)
          ? partsOfRow(
              row,
              sharing,
              parts.filter(
                (p) => p.performanceAccountId === row.performanceAccountId,
              ),
            )
          : [];
      const between = (on: typeof plansOn, from: string, to: string) =>
        plannedSince(mine(on(setupDay(from, to))), mine(on(to)), from, to);
      const { day, known, uncoveredTo } = days;
      const planned = addMoney(
        between(plansOn, known, through),
        uncoveredTo === null ? NOTHING : between(plansBefore, day, uncoveredTo),
      );
      const isPlanned = [through, setupDay(known, through)].some(
        (on) => mine(plansOn(on)).length > 0,
      );
      const suggestion = suggestPerformanceRow(row, {
        ...days,
        // A row tracked per person splits by that person's paycheck; a
        // single row for the account (even one stored under a person)
        // covers everyone's.
        accountMix: mixFor(
          plan.accounts,
          row.performanceAccountId,
          sharing.length > 1 ? row.ownerPersonId : null,
        ),
        planned: isPlanned ? { ...planned, through } : null,
        counted: ledger.counted,
        lastTransactionDay: context.lastTransactionDay,
        yearOver: today > yearEnd,
      });
      const planHasMatch = mine(plansOn(through)).some((p) => p.hasMatch);
      return { row, planned, suggestion: { ...suggestion, planHasMatch } };
    }),
  };
}

/** What the Performance form can add to each of the year's open rows. */
export async function loadPerformanceSuggestions(
  db: Db,
  year: number,
  asOf: Date,
  reads: Reads,
) {
  const { rows } = await loadRecordMoney(db, year, asOf, reads);
  return rows.filter((r) => r.row.isOpen).map((r) => r.suggestion);
}
