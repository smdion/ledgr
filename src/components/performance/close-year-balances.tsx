"use client";

/** Closing a year, step 1: each account's balance on Dec 31, or today while the year runs. */

import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { ModalCancel } from "@/components/ui/modal";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { WarningBox } from "@/components/ui/warning-lines";
import { NewSnapshotForm } from "@/components/portfolio/new-snapshot-form";
import { hasPermission, useUser } from "@/lib/context/user-context";
import {
  BALANCES_NOTES,
  balancesIntro,
  notOverWarning,
} from "@/lib/config/close-year-words";
import { calendarYear } from "@/lib/utils/date";
import { sumBy } from "@/lib/utils/math";
import { toNumber } from "@/lib/utils/numbers";

/** The last snapshot saved on or before the year's Dec 31. */
export const useYearEndSnapshot = (year: number) =>
  trpc.netWorth.portfolioSnapshots.getLatest.useQuery({
    onOrBefore: `${year}-12-31`,
  });

export function CloseYearBalances({
  year,
  date,
  over,
  onCancel,
  onSaved,
  onContinue,
}: {
  year: number;
  /** The day the balances are saved under: Dec 31, or today before it. */
  date: string;
  over: boolean;
  onCancel: () => void;
  onSaved: () => void;
  onContinue: () => void;
}) {
  const canSave = hasPermission(useUser(), "portfolio");
  const last = useYearEndSnapshot(year);
  const masters = trpc.performance.performanceAccounts.list.useQuery();

  if (queryPending([last, masters]))
    return (
      <QueryBoundary
        query={[last, masters]}
        what="your balances"
        fallback={<p className="text-muted text-sm">Loading balances...</p>}
      />
    );

  const started = calendarYear(date) === year;
  const warning = (
    <WarningBox warnings={over ? [] : [notOverWarning(year, started)]} />
  );
  const accounts = last.data?.accounts ?? [];
  const lastDate = last.data?.snapshot.snapshotDate ?? "";

  /** Why there are no balances to enter here. */
  const passedNote = () => {
    const total = sumBy(accounts, (a) => toNumber(a.amount));
    if (lastDate >= date) return BALANCES_NOTES.saved(lastDate, total);
    if (!canSave) return BALANCES_NOTES.noPermission;
    return accounts.length === 0 ? BALANCES_NOTES.noSnapshot : null;
  };
  const note = started ? passedNote() : null;
  if (note || !started)
    return (
      <div className="space-y-4 pb-4">
        {warning}
        {note && <p className="text-sm">{note}</p>}
        <div className="flex justify-end gap-3">
          <ModalCancel>
            <Button variant="secondary">Cancel</Button>
          </ModalCancel>
          {started && <Button onClick={onContinue}>Continue</Button>}
        </div>
      </div>
    );

  const closed = new Set(
    masters.data?.filter((m) => !m.isActive).map((m) => m.id),
  );
  const listsClosed = accounts.some(
    (a) =>
      a.performanceAccountId !== null && closed.has(a.performanceAccountId),
  );
  return (
    <div className="space-y-4 pb-4">
      {warning}
      <p className="text-sm">{balancesIntro(date, over)}</p>
      {listsClosed && (
        <p className="text-muted text-sm">
          {BALANCES_NOTES.closedAccount(year, over)}
        </p>
      )}
      <NewSnapshotForm
        closing={{ year, date }}
        onClose={onCancel}
        onSaved={onSaved}
      />
    </div>
  );
}
