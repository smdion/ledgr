"use client";

/** The New Snapshot form's rows: what the chosen date starts from, with the
 *  user's amounts over it. */
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { isCalendarDate } from "@/lib/utils/date";
import {
  startRows,
  withEdits,
  type AccountRow,
  type RowEdits,
} from "@/components/portfolio/snapshot-draft";

export function useSnapshotRows({
  date,
  closing,
  accounts,
  dropFills,
}: {
  date: string;
  closing: { year: number } | undefined;
  accounts: readonly { id: number; isActive: boolean }[] | undefined;
  /** The date is one SimpleFIN's balances aren't from: fills are set aside. */
  dropFills: boolean;
}) {
  const { getLatest } = trpc.netWorth.portfolioSnapshots;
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
      dropFills
        ? new Map([...allEdits].filter(([, edit]) => !edit.filled))
        : allEdits,
    [allEdits, dropFills],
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
    /** A typed amount replaces a SimpleFIN fill. */
    typeAmount: (row: AccountRow, amount: string) =>
      setEdits((prev) =>
        new Map(prev).set(row.key, { ...row, amount, filled: undefined }),
      ),
    start: start?.snapshot,
    latest: latest?.snapshot,
    isLoading: before.isLoading || newest.isLoading,
    /** The rows are this date's own: not while its start loads, or when it can't. */
    isReady:
      start !== undefined && latest !== undefined && !before.isPlaceholderData,
    error: before.error ?? newest.error,
  };
}
