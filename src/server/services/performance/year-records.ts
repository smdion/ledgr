/**
 * Makes accounts' year records (account_performance): one in every open year whose last snapshot
 * lists the account. A snapshot save and a year's close both come here, inside their transaction.
 * A closed year, and any year before one, is never added to.
 */
import { eq, inArray } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { HALF_CENT } from "@/lib/constants";
import {
  beginningMovedTo,
  firstOpenYear,
  followedBeginning,
  isTypedInto,
  newBeginning,
  newYearRecord,
  yearRecordLabel,
} from "@/lib/pure/investments/year-records";
import { calendarYear } from "@/lib/utils/date";
import { toNumber } from "@/lib/utils/numbers";
import { listPerformanceAccounts } from "@/server/data/account-names";
import {
  getAccountRowsOfYear,
  getAnnualPerformance,
} from "@/server/data/performance-rows";
import {
  lastSnapshotPerYear,
  loadYearEndSnapshots,
  loadYearStarts,
} from "@/server/services/net-worth/year-end-snapshots";
import {
  captureYearRollups,
  lockPerformanceYear,
  syncYearRollups,
} from "@/server/services/performance/performance-rollups";
import type { DbOrTx } from "@/lib/db";

type YearRecord = typeof schema.accountPerformance.$inferSelect;

/** Locks the open years up to `thisYear` and `alsoYears`, ascending, and returns the open ones. */
export async function lockOpenYears(
  tx: DbOrTx,
  thisYear: number,
  alsoYears: readonly number[],
): Promise<number[]> {
  const openYears = async () => {
    const first = firstOpenYear(await getAnnualPerformance(tx), thisYear);
    const count = Math.max(0, thisYear - first + 1);
    return Array.from({ length: count }, (_, i) => first + i);
  };
  const years = new Set([...(await openYears()), ...alsoYears]);
  for (const year of [...years].sort((a, b) => a - b))
    await lockPerformanceYear(tx, year);
  // A close can have finished while this waited: read again under the locks.
  return openYears();
}

/** An account's records in a year; one held in parts can have one per person. */
const ofAccount = (records: readonly YearRecord[], id: number) =>
  records.filter((r) => r.performanceAccountId === id);

/** Where each account ended `year`, by its records; none for an account without one. */
async function endingsOf(tx: DbOrTx, year: number) {
  const records = await getAccountRowsOfYear(tx, year);
  return (id: number): number | undefined => {
    const own = ofAccount(records, id);
    return own.length > 0
      ? own.reduce((sum, r) => sum + toNumber(r.endingBalance), 0)
      : undefined;
  };
}

/** Begins an account's record at `beginning`. One recorded in parts stays: nothing says which part
 *  each balance belongs to. */
async function beginAt(
  tx: DbOrTx,
  records: readonly YearRecord[],
  record: YearRecord,
  beginning: number,
): Promise<void> {
  if (
    ofAccount(records, record.performanceAccountId).length > 1 ||
    Math.abs(toNumber(record.beginningBalance) - beginning) < HALF_CENT
  )
    return;
  await tx
    .update(schema.accountPerformance)
    .set(beginningMovedTo(record, beginning))
    .where(eq(schema.accountPerformance.id, record.id));
}

/** Gives each open account listed in a year's last snapshot its record, in each of `years` (open,
 *  ascending, locked) that lacks it. A record that began at a snapshot follows the snapshots until
 *  someone types into it. `added` holds a snapshot's answers: whether an account it adds was opened
 *  in its year. */
export async function makeYearRecords(
  tx: DbOrTx,
  years: readonly number[],
  added?: { year: number; opened: ReadonlyMap<number, boolean> },
): Promise<void> {
  const snapshots = await loadYearEndSnapshots(tx);
  const accounts = await listPerformanceAccounts(tx);
  for (const year of years) {
    const last = snapshots.find((s) => s.year === year);
    if (!last) continue;
    const held = await getAccountRowsOfYear(tx, year);
    const before = await captureYearRollups(tx, year);
    const endedAt = await endingsOf(tx, year - 1);
    const starts = await loadYearStarts(tx, year);
    for (const record of held) {
      const start = starts.get(record.performanceAccountId);
      // With no start, no snapshot lists the account any more.
      if (
        endedAt(record.performanceAccountId) === undefined &&
        !isTypedInto(record)
      )
        await beginAt(
          tx,
          held,
          record,
          start
            ? followedBeginning(start, toNumber(record.beginningBalance))
            : 0,
        );
    }
    const opened = added?.year === year ? added.opened : undefined;
    const missing = accounts.filter(
      (a) =>
        a.isActive &&
        last.byAccount.has(a.id) &&
        ofAccount(held, a.id).length === 0,
    );
    if (missing.length > 0)
      await tx.insert(schema.accountPerformance).values(
        missing.map((a) =>
          newYearRecord(
            {
              ...a,
              performanceAccountId: a.id,
              accountLabel: yearRecordLabel(a, accounts),
            },
            year,
            {
              // The year's last snapshot lists it, so the year has a start for it.
              beginning:
                endedAt(a.id) ??
                newBeginning(starts.get(a.id)!, opened?.get(a.id)),
              ending: last.byAccount.get(a.id)!,
            },
          ),
        ),
      );
    await syncYearRollups(tx, before);
  }
}

/** Whether a new snapshot dated `date` asks when an account it adds was opened: the year it asks
 *  about, and the accounts whose year already has a start. Null when the answer can't matter: the
 *  year is closed or ahead, a later snapshot ends it, or no earlier one could have listed the
 *  account. */
export async function yearStartQuestion(
  db: DbOrTx,
  date: string,
  today: string,
): Promise<{ year: number; settled: number[] } | null> {
  const year = calendarYear(date);
  const thisYear = calendarYear(today);
  const first = firstOpenYear(await getAnnualPerformance(db), thisYear);
  if (year < first || year > thisYear) return null;
  const last = await lastSnapshotPerYear(db);
  const ofYear = last.get(year);
  if (ofYear && ofYear.date > date) return null;
  if (![...last.keys()].some((y) => y <= year)) return null;
  const starts = await loadYearStarts(db, year);
  const records = [
    ...(await getAccountRowsOfYear(db, year - 1)),
    ...(await getAccountRowsOfYear(db, year)),
  ];
  const settled = new Set(records.map((r) => r.performanceAccountId));
  for (const [account, { addedOn }] of starts)
    if (addedOn === null) settled.add(account);
  return { year, settled: [...settled] };
}

/** Next year's records begin where `year`'s end. Under both years' locks. */
export async function beginNextYear(tx: DbOrTx, year: number): Promise<void> {
  const next = await getAccountRowsOfYear(tx, year + 1);
  if (next.length === 0) return;
  const endedAt = await endingsOf(tx, year);
  const before = await captureYearRollups(tx, year + 1);
  for (const record of next) {
    const beginning = endedAt(record.performanceAccountId);
    if (beginning !== undefined) await beginAt(tx, next, record, beginning);
  }
  await syncYearRollups(tx, before);
}

/** Removes `records`, and a year's totals once its last record is gone. */
export async function removeYearRecords(
  tx: DbOrTx,
  records: readonly YearRecord[],
): Promise<void> {
  const years = [...new Set(records.map((r) => r.year))].sort((a, b) => a - b);
  for (const year of years) {
    const before = await captureYearRollups(tx, year);
    const ids = records.filter((r) => r.year === year).map((r) => r.id);
    await tx
      .delete(schema.accountPerformance)
      .where(inArray(schema.accountPerformance.id, ids));
    if ((await getAccountRowsOfYear(tx, year)).length > 0)
      await syncYearRollups(tx, before);
    else
      await tx
        .delete(schema.annualPerformance)
        .where(eq(schema.annualPerformance.year, year));
  }
}

/** Before an account is deleted: removes its records when they are all open and nobody typed into
 *  them. Otherwise removes none and returns how many it has. */
export async function removeUntypedRecordsOf(
  tx: DbOrTx,
  performanceAccountId: number,
): Promise<number> {
  const table = schema.accountPerformance;
  const load = () =>
    tx
      .select()
      .from(table)
      .where(eq(table.performanceAccountId, performanceAccountId))
      .orderBy(table.year);
  for (const { year } of await load()) await lockPerformanceYear(tx, year);
  const records = await load();
  if (records.some((r) => r.isFinalized || isTypedInto(r)))
    return records.length;
  await removeYearRecords(tx, records);
  return 0;
}

/** After a snapshot is deleted: a year entered by mistake (a mistyped date) goes with its last
 *  snapshot, unless someone typed into it. Once a year is closed, records stay: a close made them. */
export async function removeYearWithoutSnapshot(
  tx: DbOrTx,
  year: number,
): Promise<void> {
  await lockPerformanceYear(tx, year);
  const annual = await getAnnualPerformance(tx);
  if (annual.some((r) => r.isFinalized)) return;
  if ((await lastSnapshotPerYear(tx)).has(year)) return;
  const records = await getAccountRowsOfYear(tx, year);
  if (records.some(isTypedInto)) return;
  await removeYearRecords(tx, records);
}
