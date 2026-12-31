/**
 * Money in so far this year, one rule for every account: what is recorded, known through a day, then
 * the plan after that day through today. The plan's part is an estimate, and is said to be one.
 */
import type { StoredAccountType } from "@/lib/config/account-types.types";
import type { YearPart } from "@/lib/pure/investments/planned-since";
import { type AccountMoney, hasMoney, NOTHING } from "./account-money-shares";

/** One contribution's money so far, and what Ledgr knows of it. "notRecorded" is missing, never $0:
 *  its amounts are 0 only so that a total leaves it out. */
export type MoneySoFar = AccountMoney & {
  known: "recorded" | "estimated" | "notRecorded";
};

export const NOT_RECORDED: MoneySoFar = { ...NOTHING, known: "notRecorded" };

/** `money` as known once `estimated` of it is the plan's. */
export const markedSoFar = (
  money: AccountMoney,
  estimated: AccountMoney,
): MoneySoFar => ({
  ...money,
  known: hasMoney(estimated) ? "estimated" : "recorded",
});

/** How a card's money so far is marked: whether some of it is estimated, and how much of the card
 *  has no figure. */
export type SoFarMarks = {
  isEstimated: boolean;
  notRecorded: "none" | "part" | "all";
};

/** The marks of a card that holds these contributions. */
export function soFarMarks(
  contributions: readonly MoneySoFar["known"][],
): SoFarMarks {
  const missing = contributions.filter((k) => k === "notRecorded").length;
  const all = missing > 0 && missing === contributions.length;
  return {
    isEstimated: contributions.includes("estimated"),
    notRecorded: all ? "all" : missing > 0 ? "part" : "none",
  };
}

/** The marks of a total over these cards: "part" when any of them leaves money out. */
export function marksOfTotal(
  cards: readonly { soFar: SoFarMarks }[],
): SoFarMarks {
  const marks = cards.map((c) => c.soFar);
  const all =
    marks.length > 0 && marks.every(({ notRecorded }) => notRecorded === "all");
  const some = marks.some(({ notRecorded }) => notRecorded !== "none");
  return {
    isEstimated: marks.some(({ isEstimated }) => isEstimated),
    notRecorded: all ? "all" : some ? "part" : "none",
  };
}

type RecordRow = { id: number; ownerPersonId: number | null };

/**
 * Of an account's plan, the parts one of its rows counts from its own day: all of them for the only
 * row, else its owner's. A part whose person has no row goes to the first row, so each part is
 * counted once.
 */
export function partsOfRow(
  row: RecordRow,
  accountRows: readonly RecordRow[],
  accountParts: readonly YearPart[],
): YearPart[] {
  const [first] = accountRows.toSorted((a, b) => a.id - b.id);
  const rowOf = (part: YearPart) =>
    accountRows.find(
      (r) => part.personId !== null && r.ownerPersonId === part.personId,
    ) ?? first;
  return accountParts.filter(
    (part) => accountRows.length === 1 || rowOf(part)?.id === row.id,
  );
}

/**
 * What a contribution linked to no tracked account has so far: its plan (`estimate`), since nothing
 * records it. It is "notRecorded" beside an open tracked account of its type that its money may be
 * in (the same person's, or a joint one), and for a once-a-year amount, which no day says is in.
 */
export function unlinkedSoFar(
  part: Pick<YearPart, "accountType" | "personId" | "onceAYear">,
  estimate: AccountMoney,
  /** The open tracked accounts; `ownerPersonId` null: joint. */
  tracked: readonly {
    accountType: StoredAccountType;
    ownerPersonId: number | null;
  }[],
): MoneySoFar {
  const mayBeTracked = tracked.some(
    (a) =>
      a.accountType === part.accountType &&
      (a.ownerPersonId === null ||
        part.personId === null ||
        a.ownerPersonId === part.personId),
  );
  return part.onceAYear || mayBeTracked
    ? NOT_RECORDED
    : markedSoFar(estimate, estimate);
}
