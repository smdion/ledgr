import type { RouterOutputs } from "@/lib/trpc";
import type { typedAccountOf } from "@/components/accounts/account-balance-draft";
import type { ParentCategory } from "@/lib/config/account-types";
import { snapshotAccountKey } from "@/lib/pure/accounts/portfolio";
import { trackedAccountOf } from "@/lib/pure/accounts/typed-account";

type PortfolioTaxType = "preTax" | "taxFree" | "hsa" | "afterTax";
type PortfolioAccountType = string; // Derived from DB text column; validated by ACCOUNT_TYPE_CONFIG

export type AccountRow = {
  key: string; // the part's identity (keyedRows), also React's key
  institution: string;
  accountType: PortfolioAccountType;
  subType: string | null;
  label: string | null;
  taxType: PortfolioTaxType;
  ownerPersonId: number | null;
  amount: string; // editable string
  previousAmount: number; // in the snapshot it starts from, 0 when that one lacks it
  performanceAccountId: number | null; // FK to performance_accounts master
  /** True when the linked master account is closed: the server records $0
   *  whatever is submitted (resolveSnapshotAccountAmounts), so the row is
   *  held at $0 here too. */
  isClosedAccount: boolean;
  /** The snapshot the form starts from lacks this account: its amount starts
   *  blank, and it isn't saved while it is. */
  startsBlank: boolean;
  /** Set when the amount came from a SimpleFIN fill. */
  filled?: true;
  /** Set on an account typed in this form, with the category chosen where its type leaves one
   *  open, and when the household got it. With no `performanceAccountId`, saving adds the account. */
  added?: { parentCategory?: ParentCategory; got?: YearStartAnswer };
};

/** Whether an added account was opened in `year` or had before it. */
export type YearStartAnswer = { year: number; opened: boolean };

export type YearStartQuestion =
  RouterOutputs["netWorth"]["portfolioSnapshots"]["getYearStartQuestion"];

/** The year to ask about for `row`, or null when the answer can't matter: its account's year already
 *  has a start, or the date's has none to set. */
export const yearToAsk = (
  row: Pick<AccountRow, "added" | "performanceAccountId">,
  question: YearStartQuestion,
): number | null =>
  row.added &&
  question &&
  !(
    row.performanceAccountId !== null &&
    question.settled.includes(row.performanceAccountId)
  )
    ? question.year
    : null;

/** Whether `row` still needs its answer: none was given, or the date moved to another year since. */
export const needsAnswer = (
  row: Pick<AccountRow, "added" | "performanceAccountId">,
  question: YearStartQuestion,
): boolean => {
  const year = yearToAsk(row, question);
  return year !== null && row.added?.got?.year !== year;
};

type RowIdentity = Pick<
  AccountRow,
  | "performanceAccountId"
  | "institution"
  | "accountType"
  | "taxType"
  | "subType"
  | "label"
  | "ownerPersonId"
>;

type StoredRow = NonNullable<
  RouterOutputs["netWorth"]["portfolioSnapshots"]["getLatest"]
>["accounts"][number];

/** A row's part identity. An unlinked row has only its own words to go by. */
const partOf = (r: RowIdentity): string =>
  r.performanceAccountId === null
    ? JSON.stringify([
        r.institution,
        r.accountType,
        r.label,
        snapshotAccountKey(r),
      ])
    : snapshotAccountKey(r);

/** Each row with its part's identity; rows sharing one are told apart by their order. */
function keyedRows<T extends RowIdentity>(rows: readonly T[]): [string, T][] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const part = partOf(r);
    const nth = (seen.get(part) ?? 0) + 1;
    seen.set(part, nth);
    return [`${part}#${nth}`, r];
  });
}

/** The rows a new snapshot starts from: `held`, those of the last snapshot on or
 *  before its date, then the latest one's open accounts that it lacks, blank. */
export function startRows(
  held: readonly StoredRow[],
  latest: readonly StoredRow[],
  closedAccountIds: ReadonlySet<number>,
): AccountRow[] {
  const toRow = (
    [key, a]: [string, StoredRow],
    startsBlank: boolean,
  ): AccountRow => {
    const isClosedAccount =
      a.performanceAccountId !== null &&
      closedAccountIds.has(a.performanceAccountId);
    // The server saves a closed account as $0 (resolveSnapshotAccountAmounts).
    const start = isClosedAccount ? "0" : a.amount;
    return {
      key,
      institution: a.institution,
      accountType: a.accountType,
      subType: a.subType,
      label: a.label,
      taxType: a.taxType,
      ownerPersonId: a.ownerPersonId,
      amount: startsBlank ? "" : start,
      previousAmount: startsBlank ? 0 : parseFloat(start),
      performanceAccountId: a.performanceAccountId,
      isClosedAccount,
      startsBlank,
    };
  };
  const own = keyedRows(held);
  const ownKeys = new Set(own.map(([key]) => key));
  return [
    ...own.map((r) => toRow(r, false)),
    ...keyedRows(latest)
      .filter(([key]) => !ownKeys.has(key))
      .map((r) => toRow(r, true))
      .filter((row) => !row.isClosedAccount),
  ];
}

/** The accounts a form's row can be linked to. */
export type TrackedAccounts = readonly (Parameters<
  typeof trackedAccountOf
>[1][number] & { id: number })[];

/** An added row on the tracked account it names, once there is one: a draft can be older than it. */
const linkedToTracked = <
  Row extends RowIdentity & { added?: AccountRow["added"] },
>(
  row: Row,
  accounts: TrackedAccounts,
): Row =>
  row.added && row.performanceAccountId === null
    ? {
        ...row,
        performanceAccountId: trackedAccountOf(row, accounts)?.id ?? null,
      }
    : row;

/** The row for an account typed in the form: the tracked account it names, or a new one. */
export function addedRow(
  typed: NonNullable<ReturnType<typeof typedAccountOf>>,
  accounts: TrackedAccounts,
  got?: YearStartAnswer,
): AccountRow {
  const row = linkedToTracked(
    {
      institution: typed.institution,
      accountType: typed.accountType,
      subType: null,
      label: null,
      taxType: typed.taxType,
      ownerPersonId: typed.owner,
      performanceAccountId: null,
      amount: typed.balance,
      previousAmount: 0,
      isClosedAccount: false,
      startsBlank: true,
      added: { parentCategory: typed.parentCategory, got },
    },
    accounts,
  );
  return { key: `${partOf(row)}#1`, ...row };
}

/** The user's typed and filled amounts, each as its whole row, by row key. */
export type RowEdits = ReadonlyMap<string, AccountRow>;

/** The start rows with the edits over them. An edit whose open account the start
 *  lacks keeps its own row, so a date change never loses a typed amount. */
export function withEdits(
  starts: readonly AccountRow[],
  edits: RowEdits,
  closedAccountIds: ReadonlySet<number>,
): AccountRow[] {
  const isClosed = (id: number | null) =>
    id !== null && closedAccountIds.has(id);
  const left = new Map(edits);
  const rows = starts.map((row) => {
    const edit = left.get(row.key);
    left.delete(row.key);
    return edit && !row.isClosedAccount
      ? { ...row, amount: edit.amount, filled: edit.filled }
      : row;
  });
  return [
    ...rows,
    ...[...left.values()]
      .filter((edit) => !isClosed(edit.performanceAccountId))
      .map((edit) => ({ ...edit, previousAmount: 0, startsBlank: true })),
  ];
}

/** Whether a row goes into the snapshot. */
export const isSavedRow = (row: AccountRow) =>
  row.institution.trim() !== "" &&
  !(row.startsBlank && row.amount.trim() === "");

// ── Local draft (browser only) ──────────────────────────────────────────
// Lets the ~30-field snapshot form be resumed. Keyed by snapshot date, so a new date
// never inherits a stale draft; one per date per browser, not shared across devices.

const DRAFT_PREFIX = "pf-snapshot-draft:";
/** The draft shape's stamp; a draft without it is dropped, not read. */
const DRAFT_VERSION = 1;

type SnapshotDraft = {
  version: typeof DRAFT_VERSION;
  snapshotDate: string;
  notes: string;
  /** The `getLatest` snapshot id the rows were prefilled from — lets a
   *  resume detect that the account set changed and reconcile. */
  sourceSnapshotId: number | null;
  savedAt: number;
  rows: (RowIdentity & {
    amount: string;
    filled?: true;
    added?: AccountRow["added"];
    /** Whether the user set the amount: a row they didn't follows the date's
     *  start. Absent in a draft from a version that didn't record it. */
    edited?: boolean;
  })[];
};

function draftKey(date: string) {
  return `${DRAFT_PREFIX}${date}`;
}

/** Parsed browser storage is any JSON; only a stamped draft is read. */
function isCurrentDraft(value: unknown): value is SnapshotDraft {
  return (
    typeof value === "object" &&
    value !== null &&
    "version" in value &&
    value.version === DRAFT_VERSION &&
    "rows" in value &&
    Array.isArray(value.rows)
  );
}

function readDraft(date: string): SnapshotDraft | null {
  try {
    const raw = window.localStorage.getItem(draftKey(date));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isCurrentDraft(parsed)) return parsed;
    window.localStorage.removeItem(draftKey(date));
    return null;
  } catch {
    return null;
  }
}

export function writeDraft(d: Omit<SnapshotDraft, "version">): void {
  try {
    const stamped: SnapshotDraft = { version: DRAFT_VERSION, ...d };
    window.localStorage.setItem(
      draftKey(d.snapshotDate),
      JSON.stringify(stamped),
    );
  } catch {
    /* private mode / quota — a lost draft is acceptable */
  }
}

export function clearDraft(date: string): void {
  try {
    window.localStorage.removeItem(draftKey(date));
  } catch {
    /* ignore */
  }
}

/** The form's rows as a draft keeps them. */
export const draftRows = (
  rows: readonly AccountRow[],
  edits: RowEdits,
): SnapshotDraft["rows"] =>
  rows.map((r) => ({
    performanceAccountId: r.performanceAccountId,
    institution: r.institution,
    accountType: r.accountType,
    taxType: r.taxType,
    subType: r.subType,
    label: r.label,
    ownerPersonId: r.ownerPersonId,
    amount: r.amount,
    filled: r.filled,
    added: r.added,
    edited: edits.has(r.key),
  }));

/** A saved draft with the amounts its user set, ready to resume on any date. */
export type OfferedDraft = SnapshotDraft & { edits: RowEdits };

/** The date's saved draft, or null. `starts` are the same date's start rows: a
 *  row with no `edited` mark counts as typed where it differs from its start. */
export function offeredDraft(
  date: string,
  starts: readonly AccountRow[],
  accounts: TrackedAccounts,
): OfferedDraft | null {
  const draft = readDraft(date);
  if (!draft || draft.rows.length === 0) return null;
  const byKey = new Map(starts.map((row) => [row.key, row]));
  const edits = new Map<string, AccountRow>();
  const drafted = draft.rows.map((row) => linkedToTracked(row, accounts));
  for (const [key, { edited, ...row }] of keyedRows(drafted)) {
    const start = byKey.get(key);
    if (edited ?? (start && Number(row.amount) !== Number(start.amount)))
      edits.set(key, {
        key,
        previousAmount: 0,
        isClosedAccount: false,
        startsBlank: true,
        ...start,
        ...row,
      });
  }
  return { ...draft, edits };
}
