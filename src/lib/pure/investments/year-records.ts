/** An account's year records (account_performance): which years are open, what a new record holds,
 *  and how the next year's beginning follows. An account has a record in every open year whose last
 *  snapshot lists it; year-records in server/services/performance makes them. */
import { HALF_CENT } from "@/lib/constants";
import { toNumber } from "@/lib/utils/numbers";
import { computeGainLoss } from "./returns";
import type { StoredParentCategory } from "./annual-rollups";

/** The first year a record can be made or closed in: the one after the last closed year. With none
 *  closed it is last year, the oldest a close has figures for (cash, debts and pay are today's). */
export function firstOpenYear(
  annualRows: readonly { year: number; isFinalized: boolean }[],
  thisYear: number,
): number {
  const closed = annualRows.filter((r) => r.isFinalized).map((r) => r.year);
  return closed.length > 0 ? Math.max(...closed) + 1 : thisYear - 1;
}

/** The year Performance is on: the first open year with a record. Null when none has one. */
export function currentRecordYear(
  annualRows: Parameters<typeof firstOpenYear>[0],
  records: readonly { year: number }[],
  thisYear: number,
): number | null {
  const first = firstOpenYear(annualRows, thisYear);
  const open = records.map((r) => r.year).filter((year) => year >= first);
  return open.length > 0 ? Math.min(...open) : null;
}

type RecordAccount = {
  id: number;
  institution: string;
  accountLabel: string;
  ownerPersonId: number | null;
  parentCategory: StoredParentCategory;
};

/** The name an account's records are stored under, which must differ within a year: the account's
 *  own, with its id when another account has the same one. */
export function yearRecordLabel(
  account: Omit<RecordAccount, "parentCategory">,
  accounts: readonly Omit<RecordAccount, "parentCategory">[],
): string {
  const taken = accounts.some(
    (other) =>
      other.id !== account.id &&
      other.institution === account.institution &&
      other.accountLabel === account.accountLabel &&
      other.ownerPersonId === account.ownerPersonId,
  );
  return taken
    ? `${account.accountLabel} #${account.id}`
    : account.accountLabel;
}

/** A new record: the year's two balances, and no money typed yet. */
export function newYearRecord(
  account: Omit<RecordAccount, "id"> & { performanceAccountId: number },
  year: number,
  balances: { beginning: number; ending: number },
) {
  return {
    year,
    performanceAccountId: account.performanceAccountId,
    institution: account.institution,
    accountLabel: account.accountLabel,
    ownerPersonId: account.ownerPersonId,
    parentCategory: account.parentCategory,
    isActive: true,
    beginningBalance: balances.beginning.toFixed(2),
    endingBalance: balances.ending.toFixed(2),
    totalContributions: "0",
    employerContributions: "0",
    distributions: "0",
    rollovers: "0",
    fees: "0",
    yearlyGainLoss: "0",
  };
}

/** The money a record holds as it came in and went out. */
type RecordFlows = {
  totalContributions: string;
  employerContributions: string;
  distributions: string;
  rollovers: string;
  fees: string;
};

/**
 * The day a record's contributions run through once `flows` are saved. Typed over: today. As a fill
 * left them: the day it ran through (`filledThrough`), never an earlier one than before. Otherwise
 * the day it had: a changed withdrawal, transfer or fee says nothing of the contributions. Held
 * inside the record's year; null only while it holds no money at all.
 */
export function figuresThroughAfter(
  before: RecordFlows & { year: number; figuresThrough: string | null },
  flows: RecordFlows,
  today: string,
  filledThrough?: string,
): string | null {
  const start = `${before.year - 1}-12-31`;
  const end = `${before.year}-12-31`;
  const inYear = (day: string) => (day < start ? start : day > end ? end : day);
  const had = before.figuresThrough ?? start;
  if (filledThrough !== undefined) {
    const filled = inYear(filledThrough > today ? today : filledThrough);
    return filled > had ? filled : had;
  }
  const changed = (field: keyof RecordFlows) =>
    Math.abs(toNumber(flows[field]) - toNumber(before[field])) >= HALF_CENT;
  if (changed("totalContributions") || changed("employerContributions"))
    return inYear(today);
  const holdsMoney = Object.values({
    distributions: flows.distributions,
    rollovers: flows.rollovers,
    fees: flows.fees,
  }).some((v) => toNumber(v) !== 0);
  return before.figuresThrough ?? (holdsMoney ? start : null);
}

/** What the snapshots say an account held as a year began. For one added during the year (an earlier
 *  snapshot doesn't list it) that is its first balance if the household already had it, and $0 if it
 *  opened it that year. Only the household knows which, and its record's beginning is the answer. */
export type YearStart = {
  balance: number;
  /** The day of that first balance, for an account added during the year. */
  addedOn: string | null;
  /** Where the year begins when nobody has said which. */
  unanswered: number;
};

/** Where a new record begins. `openedThatYear` is New Snapshot's answer, when it asked. */
export const newBeginning = (
  start: YearStart,
  openedThatYear: boolean | undefined,
): number =>
  start.addedOn === null
    ? start.balance
    : openedThatYear === undefined
      ? start.unanswered
      : openedThatYear
        ? 0
        : start.balance;

/** Where a record nobody has typed into begins now that the snapshots changed: a $0 start of an
 *  account added during the year stays, and any other follows the snapshots. */
export const followedBeginning = (
  start: YearStart,
  beginning: number,
): number => (start.addedOn !== null && beginning === 0 ? 0 : start.balance);

/** The first balance of an account added during a record's year, which that year can start at instead
 *  of $0. Null when a record of the year before says what it held, and for one recorded in parts. */
export function firstBalanceOf<
  R extends { performanceAccountId: number; year: number },
>(
  record: R,
  records: readonly R[],
  starts: ReadonlyMap<number, YearStart>,
): { balance: number; on: string } | null {
  const start = starts.get(record.performanceAccountId);
  if (!start?.addedOn) return null;
  const others = records.some(
    (r) =>
      r !== record &&
      r.performanceAccountId === record.performanceAccountId &&
      (r.year === record.year || r.year === record.year - 1),
  );
  return others ? null : { balance: start.balance, on: start.addedOn };
}

type RecordFigures = {
  beginningBalance: string;
  totalContributions: string;
  employerContributions: string;
  distributions: string;
  rollovers: string;
  fees: string;
  endingBalance: string;
  yearlyGainLoss: string;
};

/** The gain a record's other figures give. */
export const gainOf = (r: RecordFigures): number =>
  computeGainLoss({
    beginningBalance: toNumber(r.beginningBalance),
    totalContributions: toNumber(r.totalContributions),
    distributions: toNumber(r.distributions),
    rollovers: toNumber(r.rollovers),
    fees: toNumber(r.fees),
    endingBalance: toNumber(r.endingBalance),
  });

/** Whether a record's gain is the one its other figures give. */
export const isBalanced = (r: RecordFigures): boolean =>
  Math.abs(gainOf(r) - toNumber(r.yearlyGainLoss)) < HALF_CENT;

type TypedFigures = Record<
  Exclude<keyof RecordFigures, "beginningBalance" | "endingBalance">,
  string | number
> & { note: string | null };

/** Whether anyone has entered money, a gain or a note in a record. */
export const isTypedInto = (r: TypedFigures): boolean =>
  r.note !== null ||
  [
    r.totalContributions,
    r.employerContributions,
    r.distributions,
    r.rollovers,
    r.fees,
    r.yearlyGainLoss,
  ].some((figure) => toNumber(figure) !== 0);

/** The years whose records hold snapshot balances alone: nobody has typed into one yet. Their $0
 *  money in, fees and gains are missing, so the pages that compare years leave them out. */
export function untypedYears(
  records: readonly (TypedFigures & { year: number })[],
): Set<number> {
  const years = new Set(records.map((r) => r.year));
  for (const record of records)
    if (isTypedInto(record)) years.delete(record.year);
  return years;
}

/** What a record changes to begin at `beginning`: one that balanced stays balanced, and one nobody
 *  has typed into keeps its $0 gain. */
export function beginningMovedTo(
  record: RecordFigures & { note: string | null },
  beginning: number,
): { beginningBalance: string; yearlyGainLoss?: string } {
  const moved = { beginningBalance: beginning.toFixed(2) };
  return isTypedInto(record) && isBalanced(record)
    ? { ...moved, yearlyGainLoss: gainOf({ ...record, ...moved }).toFixed(2) }
    : moved;
}
