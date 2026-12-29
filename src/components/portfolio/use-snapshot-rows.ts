"use client";

/** The New Snapshot form's rows: what the chosen date starts from, with the
 *  user's amounts over it. */
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { isCalendarDate } from "@/lib/utils/date";
import { takesLinkedBalances } from "@/lib/pure/accounts/portfolio";
import {
  startRows,
  withEdits,
  type AccountRow,
  type RowEdits,
  type YearStartAnswer,
} from "@/components/portfolio/snapshot-draft";
import { sameName } from "@/lib/pure/accounts/typed-account";

export function useSnapshotRows({
  date,
  closing,
  accounts,
  today,
}: {
  date: string;
  closing: { year: number } | undefined;
  accounts: readonly { id: number; isActive: boolean }[] | undefined;
  today: string;
}) {
  const takesLinked = takesLinkedBalances(date, today);
  const { getLatest, getYearStartQuestion } = trpc.netWorth.portfolioSnapshots;
  // Closing a year adds no account.
  const question = getYearStartQuestion.useQuery(
    { date },
    { enabled: isCalendarDate(date) && !closing },
  );
  const before = getLatest.useQuery(
    { onOrBefore: closing ? `${closing.year}-12-31` : date },
    { enabled: isCalendarDate(date), placeholderData: (prev) => prev },
  );
  // Closing a year lists only the accounts that year's last snapshot holds.
  const newest = getLatest.useQuery(undefined, { enabled: !closing });
  const start = before.data;
  const latest = closing ? start : newest.data;
  const [allEdits, setEdits] = useState<RowEdits>(new Map());

  const closed = useMemo(
    () => new Set(accounts?.filter((a) => !a.isActive).map((a) => a.id)),
    [accounts],
  );
  const starts = useMemo(
    () => startRows(start?.accounts ?? [], latest?.accounts ?? [], closed),
    [start, latest, closed],
  );
  const edits = useMemo(
    () =>
      takesLinked
        ? allEdits
        : new Map([...allEdits].filter(([, edit]) => !edit.filled)),
    [allEdits, takesLinked],
  );
  const rows = useMemo(
    () => withEdits(starts, edits, closed),
    [starts, edits, closed],
  );

  return {
    starts,
    rows,
    edits,
    setEdits,
    /** False on a date SimpleFIN's balances aren't from: its fills are set aside. */
    takesLinked,
    /** A typed amount replaces a SimpleFIN fill. */
    typeAmount: (row: AccountRow, amount: string) =>
      setEdits((prev) =>
        new Map(prev).set(row.key, { ...row, amount, filled: undefined }),
      ),
    /** Puts an account typed in the form in the list; `removeAdded` takes it out again. */
    addRow: (row: AccountRow) =>
      setEdits((prev) => new Map(prev).set(row.key, row)),
    /** What to ask about an account typed in the form; undefined while it loads. */
    question: question.data,
    /** Answers it for an added account, all its parts at once. */
    answer: (row: AccountRow, got: YearStartAnswer | undefined) =>
      setEdits(
        (prev) =>
          new Map(
            [...prev].map(([key, edit]) => [
              key,
              edit.added && sameName(edit, row)
                ? { ...edit, added: { ...edit.added, got } }
                : edit,
            ]),
          ),
      ),
    removeAdded: (row: AccountRow) =>
      setEdits((prev) => new Map([...prev].filter(([key]) => key !== row.key))),
    start: start?.snapshot,
    latest: latest?.snapshot,
    isLoading: before.isLoading || newest.isLoading,
    /** The rows are this date's own: not while its start loads, or when it can't. */
    isReady:
      start !== undefined && latest !== undefined && !before.isPlaceholderData,
    error: before.error ?? newest.error ?? question.error,
  };
}
