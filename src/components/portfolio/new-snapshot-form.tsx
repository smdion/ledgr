"use client";

/** New portfolio snapshot editor: prefills each account's balance from the last snapshot on or
 *  before its date (grouped by performance account) and saves through portfolioSnapshots.create. */

import { useState, useEffect, useRef } from "react";
import { trpc } from "@/lib/trpc";
import {
  formatCurrency,
  formatDate,
  accountDisplayName,
  personDisplayName,
} from "@/lib/utils/format";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { gainLossTextColor } from "@/lib/utils/colors";
import { useToday } from "@/lib/hooks/use-today";
import { snapshotAccountKey } from "@/lib/pure/accounts/portfolio";
import { snapshotRowLabel } from "@/lib/pure/accounts/snapshot-row-label";
import { TrendingUp, TrendingDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SettingsLink } from "@/components/ui/settings-link";
import { PortfolioAccountsLink } from "@/components/portfolio/portfolio-accounts-link";
import {
  AddSnapshotAccount,
  type SnapshotAccountDraft,
} from "@/components/portfolio/add-snapshot-account";
import { YearStartField } from "@/components/portfolio/year-start-field";
import { hasPermission, useUser } from "@/lib/context/user-context";
import { SimplefinFillNote } from "@/components/portfolio/simplefin-fill-note";
import { SnapshotDateAndNotes } from "@/components/portfolio/snapshot-date-and-notes";
import { SnapshotStartNote } from "@/components/portfolio/snapshot-start-note";
import { useSnapshotRows } from "@/components/portfolio/use-snapshot-rows";
import {
  clearDraft,
  draftRows,
  isSavedRow,
  needsAnswer,
  offeredDraft,
  writeDraft,
  yearToAsk,
  type AccountRow,
  type OfferedDraft,
} from "@/components/portfolio/snapshot-draft";
import { snapshotSavedToast } from "@/lib/config/snapshot-sync-labels";
import { toast } from "@/lib/hooks/use-toast";

// Form-specific grouping: works with AccountRow + perfAccounts + people data
type FormRowGroup = {
  key: string;
  perfName: string;
  institution: string;
  rows: (AccountRow & { subLabel: string })[];
};

function groupFormRows(
  rows: AccountRow[],
  perfAccounts: (Parameters<typeof accountDisplayName>[0] & {
    id: number;
    accountType: string;
    ownerPersonId: number | null;
  })[],
  people: { id: number; name: string }[],
): FormRowGroup[] {
  const perfMap = new Map(perfAccounts.map((p) => [p.id, p]));
  const peopleMap = new Map(people.map((p) => [p.id, p.name]));
  const groups = new Map<string, FormRowGroup>();

  for (const row of rows) {
    const pa = row.performanceAccountId
      ? perfMap.get(row.performanceAccountId)
      : null;
    const key = row.performanceAccountId
      ? `perf-${row.performanceAccountId}`
      : `unlinked-${row.institution}-${row.accountType}`;

    let group = groups.get(key);
    if (!group) {
      const perfName = accountDisplayName(
        pa ?? {
          // null, so accountDisplayName builds the name with its own casing.
          accountLabel: null,
          accountType: row.accountType,
          institution: row.institution,
          label: null,
        },
      );
      group = { key, perfName, institution: row.institution, rows: [] };
      groups.set(key, group);
    }
    group.rows.push({ ...row, subLabel: "" }); // subLabel computed below
  }

  // Compute sub-labels (owner prefix + sub-account type + tax type)
  const allGroups = Array.from(groups.values());
  for (const group of allGroups) {
    const pa = group.rows[0]?.performanceAccountId
      ? perfMap.get(group.rows[0].performanceAccountId)
      : null;
    // DESIGN.md's owner-prefix rule: the performance account is joint AND sub-rows have
    // different ownerPersonIds. An unlinked group (pa === null) has no account to check,
    // so only the owner-id test applies (as in groupByPerformanceAccount).
    const isJointPerfAccount = pa ? pa.ownerPersonId == null : true;
    const ownerIds = new Set(
      group.rows.map((r: AccountRow & { subLabel: string }) => r.ownerPersonId),
    );
    const hasMultipleOwners = isJointPerfAccount && ownerIds.size > 1;

    for (const row of group.rows) {
      row.subLabel = snapshotRowLabel({
        ...row,
        owner: hasMultipleOwners
          ? personDisplayName(row.ownerPersonId, peopleMap)
          : null,
        perfAccountType: pa?.accountType ?? null,
      });
    }
  }

  // Sort by institution first, then by name within institution
  return allGroups.sort(
    (a, b) =>
      a.institution.localeCompare(b.institution) ||
      a.perfName.localeCompare(b.perfName),
  );
}

export function NewSnapshotForm({
  closing,
  onClose,
  onSaved,
}: {
  /** Closing a year: the day is fixed, and the rows start from that year's last snapshot. */
  closing?: { year: number; date: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data: perfAccounts, isLoading: loadingPerfAccounts } =
    trpc.performance.performanceAccounts.list.useQuery();
  const { data: people, isLoading: loadingPeople } =
    trpc.people.list.useQuery();
  const createMutation = trpc.netWorth.portfolioSnapshots.create.useMutation({
    onSuccess: (data) => {
      // A toast, since saving closes this form.
      const said = snapshotSavedToast(data.apiSyncResult, data.apiPullResult);
      if (said) toast(said.message, said.variant, said.duration);
      clearDraft(snapshotDate);
      onSaved();
    },
  });

  const { data: snapshotTotals } = trpc.netWorth.listSnapshotTotals.useQuery();
  // Hidden (no error shown) without the portfolio permission it needs.
  const { data: suggestions } =
    trpc.investments.listSnapshotSuggestions.useQuery(undefined, {
      retry: false,
    });
  const [filled, setFilled] = useState(false);
  const [accountNotes, setAccountNotes] = useState<
    Map<number, NonNullable<typeof suggestions>["accounts"][number]>
  >(new Map());

  const today = calendarDateOf(useToday());
  const firstDate = closing?.date ?? today;
  const [snapshotDate, setSnapshotDate] = useState<string>(firstDate);
  const [notes, setNotes] = useState("");
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [pendingDraft, setPendingDraft] = useState<OfferedDraft | null>(null);
  const didInit = useRef(false);

  const { rows, edits, setEdits, start, isReady, question, ...form } =
    useSnapshotRows({
      date: snapshotDate,
      closing,
      accounts: perfAccounts,
      today,
    });

  // A local draft for the first date is offered once that date's rows load, not
  // restored, unless the date already has a saved snapshot.
  const firstReady = isReady && snapshotDate === firstDate;
  useEffect(() => {
    if (didInit.current || !firstReady || loadingPerfAccounts) return;
    didInit.current = true;

    const draft = offeredDraft(firstDate, form.starts, perfAccounts ?? []);
    if (draft && !snapshotTotals?.some((s) => s.date === firstDate)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time init: surface a localStorage draft
      setPendingDraft(draft);
    }
  }, [
    firstReady,
    loadingPerfAccounts,
    perfAccounts,
    snapshotTotals,
    firstDate,
    form.starts,
  ]);

  const resumeDraft = () => {
    if (!pendingDraft) return;
    setEdits(new Map([...pendingDraft.edits, ...edits]));
    setNotes(pendingDraft.notes);
    setDraftSavedAt(pendingDraft.savedAt);
    setPendingDraft(null);
  };

  const discardDraft = () => {
    clearDraft(pendingDraft?.snapshotDate ?? snapshotDate);
    setPendingDraft(null);
    setDraftSavedAt(null);
    setEdits(new Map());
    setNotes("");
  };

  // Autosave, debounced and keyed by date: a date change starts a new draft.
  const startId = start?.id ?? null;
  useEffect(() => {
    if (!didInit.current || !isReady || pendingDraft) return;
    const t = setTimeout(() => {
      const savedAt = Date.now();
      writeDraft({
        snapshotDate,
        notes,
        sourceSnapshotId: startId,
        savedAt,
        rows: draftRows(rows, edits),
      });
      setDraftSavedAt(savedAt);
    }, 800);
    return () => clearTimeout(t);
  }, [rows, edits, isReady, notes, snapshotDate, startId, pendingDraft]);

  /** Each linked sub-account's live balance; a typed amount stays. */
  const fillFromSimplefin = () => {
    if (!suggestions) return;
    const byKey = new Map(suggestions.amounts.map((s) => [s.key, s.amount]));
    const filledRows = rows.flatMap((r): [string, AccountRow][] => {
      const amount = byKey.get(snapshotAccountKey(r));
      return amount === undefined || r.isClosedAccount || edits.has(r.key)
        ? []
        : [[r.key, { ...r, amount: amount.toFixed(2), filled: true }]];
    });
    setEdits(new Map([...edits, ...filledRows]));
    setFilled(true);
    setAccountNotes(
      new Map(suggestions.accounts.map((a) => [a.performanceAccountId, a])),
    );
  };

  const [adding, setAdding] = useState<SnapshotAccountDraft | null>(null);
  // Closing a year lists that year's accounts only. Saving a new one adds a performance account.
  const canAdd = hasPermission(useUser(), "performance") && !closing;

  const savedRows = rows.filter(isSavedRow);
  const handleSave = () => {
    const accounts = savedRows.map((r) => ({
      institution: r.institution,
      taxType: r.taxType,
      accountType:
        r.accountType as import("@/lib/config/account-types").AccountCategory,
      subType: r.subType ?? null,
      label: r.label ?? null,
      amount: r.amount,
      ownerPersonId: r.ownerPersonId,
      performanceAccountId: r.performanceAccountId,
      ...(r.added &&
        r.performanceAccountId === null && {
          newAccount: true,
          parentCategory: r.added.parentCategory,
        }),
      ...(yearToAsk(r, question ?? null) !== null && {
        openedThatYear: r.added?.got?.opened,
      }),
    }));
    createMutation.mutate({
      snapshotDate,
      notes: notes || null,
      accounts,
    });
  };

  const newTotal = rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
  const prevTotal = rows.reduce((s, r) => s + r.previousAmount, 0);
  const totalDelta = newTotal - prevTotal;

  if (form.isLoading || loadingPeople || loadingPerfAccounts) {
    return (
      <p className="text-muted text-sm">Loading latest snapshot data...</p>
    );
  }

  const allGroups = groupFormRows(rows, perfAccounts ?? [], people ?? []);
  // Bucket by institution (order preserved from groupFormRows sort)
  const byInstitution = new Map<string, typeof allGroups>();
  for (const g of allGroups) {
    const arr = byInstitution.get(g.institution) ?? [];
    arr.push(g);
    byInstitution.set(g.institution, arr);
  }

  return (
    <div className="space-y-4">
      {pendingDraft && (
        <div className="flex items-center justify-between rounded-md border border-blue-300 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          <span>
            You have an unsaved draft for {pendingDraft.snapshotDate} from{" "}
            {new Date(pendingDraft.savedAt).toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
            .
          </span>
          <span className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={resumeDraft}
              className="font-semibold text-blue-700 hover:underline"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={discardDraft}
              className="text-blue-600 hover:underline"
            >
              Discard
            </button>
          </span>
        </div>
      )}

      {form.takesLinked && suggestions && suggestions.amounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded bg-blue-50 p-2 text-xs text-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
          <span>
            {filled
              ? "Filled from SimpleFIN — check each balance, then save. Accounts without a feed keep their last value; amounts you'd typed were kept."
              : "Fill balances from your linked SimpleFIN accounts."}
          </span>
          {!filled && (
            <button
              type="button"
              onClick={fillFromSimplefin}
              className="rounded bg-blue-600 px-2 py-0.5 text-white hover:bg-blue-700"
            >
              Fill from SimpleFIN
            </button>
          )}
        </div>
      )}
      {form.takesLinked && suggestions && suggestions.unplaced.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
          <p className="font-medium">
            SimpleFIN shows money no part of this snapshot holds:
          </p>
          <ul className="mt-0.5 list-disc pl-4">
            {suggestions.unplaced.map((u) => {
              const pa = (perfAccounts ?? []).find(
                (p) => p.id === u.performanceAccountId,
              );
              return (
                <li key={u.feedId}>
                  {formatCurrency(u.balance)} in {u.name}
                  {pa && ` (linked to ${accountDisplayName(pa)})`} —{" "}
                  {u.reason === "part_gone"
                    ? "it's linked to a part that's no longer in your snapshot."
                    : "the account has no part for it."}
                </li>
              );
            })}
          </ul>
          <p className="mt-1">
            Add the missing part in{" "}
            <PortfolioAccountsLink className="underline" /> (the account →
            Sub-accounts), then link it in{" "}
            <SettingsLink
              tab="integrations"
              section="simplefin"
              className="underline"
            />
            .
          </p>
        </div>
      )}

      {!closing && (
        <SnapshotDateAndNotes
          date={snapshotDate}
          onDate={setSnapshotDate}
          notes={notes}
          onNotes={setNotes}
        />
      )}
      {isReady && (
        <SnapshotStartNote
          start={start}
          latest={form.latest}
          hasBlankStarts={form.starts.some((r) => r.startsBlank)}
          takesLinked={form.takesLinked}
        />
      )}

      {/* Account rows — grouped by performance account */}
      <div>
        {Array.from(byInstitution.entries()).map(
          ([institution, instGroups]) => {
            const instTotal = instGroups.reduce(
              (s, g) =>
                s +
                g.rows.reduce((rs, r) => rs + (parseFloat(r.amount) || 0), 0),
              0,
            );
            const instPrev = instGroups.reduce(
              (s, g) => s + g.rows.reduce((rs, r) => rs + r.previousAmount, 0),
              0,
            );
            const instDelta = instTotal - instPrev;
            return (
              <div key={institution} className="mb-4 last:mb-0">
                {/* Institution header */}
                <div className="border-strong flex items-center gap-3 border-b-2 py-1.5">
                  <span className="text-primary flex-1 text-sm font-bold">
                    {institution}
                  </span>
                  <span className="text-primary text-sm font-bold tabular-nums">
                    {formatCurrency(instTotal)}
                  </span>
                  {instPrev > 0 && instDelta !== 0 && (
                    <span
                      className={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${gainLossTextColor(instDelta, "bad")}`}
                    >
                      {instDelta > 0 ? (
                        <TrendingUp className="h-3 w-3 flex-shrink-0" />
                      ) : (
                        <TrendingDown className="h-3 w-3 flex-shrink-0" />
                      )}
                      {formatCurrency(Math.abs(instDelta))}
                    </span>
                  )}
                </div>
                {instGroups.map((group) => {
                  const groupTotal = group.rows.reduce(
                    (s, r) => s + (parseFloat(r.amount) || 0),
                    0,
                  );
                  const groupPrev = group.rows.reduce(
                    (s, r) => s + r.previousAmount,
                    0,
                  );
                  const groupDelta = groupTotal - groupPrev;
                  const id = group.rows[0]?.performanceAccountId;
                  const note = id != null ? accountNotes.get(id) : undefined;
                  return (
                    <div key={group.key} className="mb-2 last:mb-0">
                      {/* Account sub-header */}
                      <div className="border-strong flex items-center gap-3 border-b py-1 pl-3">
                        <span className="text-primary flex-1 text-xs font-semibold">
                          {group.perfName}
                        </span>
                        <span className="text-primary text-xs font-semibold tabular-nums">
                          {formatCurrency(groupTotal)}
                        </span>
                        {groupPrev > 0 && groupDelta !== 0 && (
                          <span
                            className={`text-caption inline-flex items-center gap-0.5 font-medium tabular-nums ${gainLossTextColor(groupDelta, "bad")}`}
                          >
                            {groupDelta > 0 ? (
                              <TrendingUp className="h-3 w-3 flex-shrink-0" />
                            ) : (
                              <TrendingDown className="h-3 w-3 flex-shrink-0" />
                            )}
                            {formatCurrency(Math.abs(groupDelta))}
                          </span>
                        )}
                      </div>
                      {note && group.rows.some((r) => r.filled) && (
                        <SimplefinFillNote
                          note={note}
                          snapshotTooOld={suggestions?.snapshotTooOld}
                        />
                      )}
                      {/* Sub-rows */}
                      {group.rows.map((row) => {
                        const amt = parseFloat(row.amount) || 0;
                        const delta = amt - row.previousAmount;
                        const changed =
                          row.previousAmount > 0 && Math.abs(delta) > 0.005;
                        return (
                          <div
                            key={row.key}
                            className="border-subtle flex items-center gap-3 border-b py-1.5 pl-6"
                          >
                            <span className="text-muted flex-1 text-xs">
                              {row.subLabel}
                              {row.isClosedAccount && (
                                <span className="text-micro bg-surface-strong text-muted ml-1.5 rounded px-1 py-0.5 font-semibold">
                                  CLOSED
                                </span>
                              )}
                              {row.added && (
                                <Button
                                  type="button"
                                  variant="danger-ghost"
                                  size="xs"
                                  className="ml-2"
                                  onClick={() => form.removeAdded(row)}
                                >
                                  Remove
                                </Button>
                              )}
                              {question && needsAnswer(row, question) && (
                                <YearStartField
                                  year={question.year}
                                  answer={row.added?.got}
                                  setAnswer={(got) => form.answer(row, got)}
                                />
                              )}
                            </span>
                            <div className="flex flex-col items-end gap-0.5">
                              <div
                                className={`border-default flex items-center rounded border focus-within:ring-1 focus-within:ring-blue-500 ${row.isClosedAccount ? "opacity-50" : ""}`}
                                title={
                                  row.isClosedAccount
                                    ? "This account is closed — its balance is always recorded as $0"
                                    : undefined
                                }
                              >
                                <span className="text-muted pl-1.5 text-xs select-none">
                                  $
                                </span>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={row.amount}
                                  disabled={row.isClosedAccount}
                                  onChange={(e) =>
                                    form.typeAmount(row, e.target.value)
                                  }
                                  className="text-primary focus-visible:ring-offset-surface-primary w-28 rounded bg-transparent px-1 py-0.5 text-right text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1 disabled:cursor-not-allowed"
                                />
                              </div>
                              {row.isClosedAccount ? null : row.previousAmount ===
                                0 ? (
                                <span className="text-caption bg-surface-sunken text-faint rounded px-1 py-0.5 font-medium">
                                  new
                                </span>
                              ) : changed ? (
                                <span className="text-caption text-faint tabular-nums">
                                  was {formatCurrency(row.previousAmount)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            );
          },
        )}
        {canAdd && isReady && question !== undefined && (
          <AddSnapshotAccount
            owners={people ?? []}
            accounts={perfAccounts ?? []}
            rows={rows}
            draft={adding}
            setDraft={setAdding}
            question={question}
            onAdd={form.addRow}
          />
        )}
        {/* Total */}
        <div className="border-strong mt-2 flex items-center gap-3 border-t-2 py-2">
          <span className="flex-1 text-sm font-semibold">Total</span>
          <span className="text-sm font-bold tabular-nums">
            {formatCurrency(newTotal)}
          </span>
          {prevTotal > 0 && totalDelta !== 0 && (
            <span
              className={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${gainLossTextColor(totalDelta, "bad")}`}
            >
              {totalDelta > 0 ? (
                <TrendingUp className="h-3 w-3 flex-shrink-0" />
              ) : (
                <TrendingDown className="h-3 w-3 flex-shrink-0" />
              )}
              {formatCurrency(Math.abs(totalDelta))}
            </span>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-3">
        {draftSavedAt != null && (
          <span className="text-faint text-xs">
            Draft saved on this device ·{" "}
            {formatDate(new Date(draftSavedAt), "time")}
          </span>
        )}
        <div className="flex-1" />
        {draftSavedAt != null && (
          <button
            type="button"
            onClick={discardDraft}
            className="text-muted px-2 py-1.5 text-sm hover:text-red-600"
          >
            Discard draft
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="text-muted hover:text-primary border-strong rounded border px-3 py-1.5 text-sm"
        >
          {closing ? "Cancel" : "Close"}
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={
            createMutation.isPending ||
            !isReady ||
            adding !== null ||
            savedRows.some(
              (r) =>
                r.added && (question === undefined || needsAnswer(r, question)),
            ) ||
            savedRows.length === 0
          }
          className="rounded bg-blue-600 px-4 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {createMutation.isPending
            ? "Saving..."
            : closing
              ? "Save and continue"
              : "Save Snapshot"}
        </button>
      </div>

      {(createMutation.error ?? form.error) && (
        <p className="text-sm text-red-600">
          Error: {(createMutation.error ?? form.error)?.message}
        </p>
      )}
    </div>
  );
}
