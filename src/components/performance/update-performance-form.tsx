"use client";

import React, { useState, useEffect, useRef, useCallback, useId } from "react";
import { trpc } from "@/lib/trpc";
import {
  formatCurrency,
  formatDate,
  accountDisplayName,
} from "@/lib/utils/format";
import { calendarYear } from "@/lib/utils/date";
import { computeGainLoss } from "@/lib/pure/investments/returns";
import { getDisplayConfig } from "@/lib/config/account-types";
import {
  CASH_BASIS_HELP,
  combineCashBasisGainLoss,
} from "@/lib/config/display-labels";
import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import {
  EMPLOYER_PART_MISSING,
  firstBalanceSays,
  PERF_FIELD_HELP,
  performanceTips,
} from "@/lib/config/performance-help";
import {
  PERF_FIELDS,
  PERF_NOTE_MAX,
  type PerfField,
} from "@/lib/pure/investments/performance-annotations";
import { keepsEnteredGain } from "@/lib/pure/investments/performance-checks";
import { Was } from "./row-difference";
import type { UpdateFormRow, UpdatePerformanceFormProps } from "./types";

type EndingBalanceSource = "snapshot" | "manual";

export function UpdatePerformanceForm({
  currentYear,
  accountRows: currentYearAccounts,
  closing = false,
  onClose,
  onSaved,
}: UpdatePerformanceFormProps) {
  // The rows are filled once, so they wait for a refetch too, not only a first load.
  const { data: lastSnap, isFetching: loadingSnap } =
    trpc.netWorth.portfolioSnapshots.getLatest.useQuery({
      onOrBefore: `${currentYear}-12-31`,
    });
  // An earlier year's snapshot isn't how this year ended.
  const snapshotYear = calendarYear(lastSnap?.snapshot.snapshotDate ?? "");
  const yearSnap = snapshotYear === currentYear ? lastSnap : null;
  const batchMutation = trpc.performance.batchUpdateAccounts.useMutation({
    onSuccess: onSaved,
  });

  // Hidden (no error shown) without the portfolio permission it needs.
  const { data: found } = trpc.investments.listPerformanceSuggestions.useQuery(
    { year: currentYear },
    { retry: false },
  );

  const [endingBalanceSource, setEndingBalanceSource] =
    useState<EndingBalanceSource>("snapshot");
  const [rows, setRows] = useState<UpdateFormRow[] | null>(null);
  const [fill, setFill] = useState<{
    year: number;
    counted: Record<string, string>;
    /** Row id → what the fill put in, and the day it runs through. */
    filled: Record<
      string,
      { through: string; employee: number; employer: number }
    >;
  } | null>(null);
  const [fillNotes, setFillNotes] = useState<Map<number, string>>(new Map());
  const didInit = useRef(false);

  // Build snapshot lookup: performanceAccountId → sum of amounts
  const snapshotByPerfAccount = useRef(new Map<number, number>());
  useEffect(() => {
    const map = new Map<number, number>();
    for (const a of yearSnap?.accounts ?? []) {
      if (!a.performanceAccountId) continue;
      const held = map.get(a.performanceAccountId) ?? 0;
      map.set(a.performanceAccountId, held + parseFloat(a.amount));
    }
    snapshotByPerfAccount.current = map;
  }, [yearSnap]);

  useEffect(() => {
    if (didInit.current || loadingSnap) return;
    didInit.current = true;

    const filtered = currentYearAccounts.filter(
      (a) => a.year === currentYear && a.isActive,
    );

    const initial: UpdateFormRow[] = filtered.map((a) => {
      const snapBalance =
        a.performanceAccountId !== null
          ? (snapshotByPerfAccount.current.get(a.performanceAccountId) ?? null)
          : null;
      const employeeContrib = a.totalContributions - a.employerContributions;
      return {
        accountPerformanceId: a.id,
        performanceAccountId: a.performanceAccountId,
        accountType: a.accountType,
        subType: a.subType,
        displayName: accountDisplayName({
          ...a,
          accountType: a.accountType ?? undefined,
        }),
        institution: a.institution,
        parentCategory: a.parentCategory,
        beginningBalance: String(a.beginningBalance),
        previousEnding: (() => {
          const chain = a.checks?.find((c) => c.kind === "chain");
          return chain?.kind === "chain" ? chain.previousEnding : null;
        })(),
        firstBalance: a.firstBalance,
        employeeContrib: String(employeeContrib),
        employerContributions: String(a.employerContributions),
        distributions: String(a.distributions),
        rollovers: String(a.rollovers),
        fees: String(a.fees),
        endingBalance: String(a.endingBalance),
        yearlyGainLoss: String(a.yearlyGainLoss),
        gainLossOverride: keepsEnteredGain(a),
        note: a.note ?? "",
        estimatedFields: a.estimatedFields ?? [],
        snapshotEndingBalance: snapBalance,
        original: {
          beginningBalance: a.beginningBalance,
          employeeContrib,
          employerContributions: a.employerContributions,
          distributions: a.distributions,
          rollovers: a.rollovers,
          fees: a.fees,
          endingBalance: a.endingBalance,
          yearlyGainLoss: a.yearlyGainLoss,
        },
      };
    });
    setRows(initial);
  }, [loadingSnap, currentYearAccounts, currentYear]);

  const updateRow = useCallback(
    (
      id: number,
      field: keyof UpdateFormRow,
      value: string | boolean | PerfField[],
    ) => {
      setRows(
        (prev) =>
          prev?.map((r) =>
            r.accountPerformanceId === id ? { ...r, [field]: value } : r,
          ) ?? null,
      );
    },
    [],
  );

  const getEndingBalance = useCallback(
    (row: UpdateFormRow): number => {
      if (
        endingBalanceSource === "snapshot" &&
        row.snapshotEndingBalance !== null
      ) {
        return row.snapshotEndingBalance;
      }
      return parseFloat(row.endingBalance) || 0;
    },
    [endingBalanceSource],
  );

  const getComputedGainLoss = useCallback(
    (row: UpdateFormRow): number => {
      const totalContrib =
        (parseFloat(row.employeeContrib) || 0) +
        (parseFloat(row.employerContributions) || 0);
      return computeGainLoss({
        endingBalance: getEndingBalance(row),
        beginningBalance: parseFloat(row.beginningBalance) || 0,
        totalContributions: totalContrib,
        distributions: parseFloat(row.distributions) || 0,
        rollovers: parseFloat(row.rollovers) || 0,
        fees: parseFloat(row.fees) || 0,
      });
    },
    [getEndingBalance],
  );

  /** Stored figures plus what no saved fill has counted; an edited field stays. */
  const fillFromSimplefin = () => {
    if (!rows || !found) return;
    const byId = new Map(
      found.accounts.map((a) => [a.accountPerformanceId, a]),
    );
    const notes = new Map<number, string>();
    const record: NonNullable<typeof fill> = {
      year: found.year,
      counted: {},
      filled: {},
    };
    setRows(
      rows.map((r) => {
        const s = byId.get(r.accountPerformanceId);
        // The form switches to manual ending balances below; each row starts
        // from what it showed (its snapshot, or a balance typed in).
        const shownEnding =
          endingBalanceSource === "snapshot"
            ? String(r.snapshotEndingBalance ?? r.endingBalance)
            : r.endingBalance;
        if (!s || (s.feed !== "linked" && !s.estimate)) {
          notes.set(
            r.accountPerformanceId,
            s?.feed === "ambiguous"
              ? "Linked in SimpleFIN to the whole account — link each person's sub-account to fill this."
              : "No SimpleFIN feed — enter by hand.",
          );
          return { ...r, endingBalance: shownEnding };
        }
        record.filled[r.accountPerformanceId] = {
          through: s.filledThrough,
          employee: s.suggested.employeeContrib,
          employer: s.suggested.employerContributions,
        };
        Object.assign(record.counted, s.counted);
        const untouched = (field: keyof typeof r.original, value: string) =>
          (parseFloat(value) || 0) === r.original[field];
        const fill = (
          field: keyof typeof r.original & keyof UpdateFormRow,
          value: number,
        ) =>
          untouched(field, r[field] as string)
            ? value.toFixed(2)
            : (r[field] as string);
        const kept = (
          [
            "employeeContrib",
            "employerContributions",
            "distributions",
            "rollovers",
            "fees",
          ] as const
        ).some((f) => !untouched(f, r[f]));
        const a = s.added;
        const parts = [
          a.contributions && `${formatCurrency(a.contributions)} in`,
          a.distributions && `${formatCurrency(a.distributions)} out`,
          a.rollovers &&
            `${formatCurrency(a.rollovers)} moved between your accounts${a.unmatchedTransfers ? ` (${formatCurrency(a.unmatchedTransfers)} marked by hand, no matching side found)` : ""}`,
          a.fees && `${formatCurrency(a.fees)} fees`,
        ].filter(Boolean);
        notes.set(
          r.accountPerformanceId,
          [
            s.estimate &&
              `${s.balanceOnly ? "SimpleFIN sends only a balance for this account" : "No SimpleFIN feed"} — estimated ${formatCurrency(s.estimate.employee + s.estimate.employer)} of contributions from your paycheck setup since ${formatDate(s.since, "medium")}. Check against a statement, and add any withdrawals${s.balanceOnly ? "" : " and the ending balance"} by hand.`,
            !s.estimate && parts.length
              ? `Added from SimpleFIN since ${formatDate(s.since, "medium")}: ${parts.join(", ")}.`
              : !s.estimate &&
                `Nothing new from SimpleFIN since ${formatDate(s.since, "medium")}.`,
            a.estimated &&
              !s.estimate &&
              "Employee/employer split estimated from your paycheck setup.",
            s.missingBefore &&
              `SimpleFIN transactions only go back to ${formatDate(s.missingBefore, "medium")} — add anything before that by hand.`,
            s.uncertainCount > 0 &&
              `Ledgr wasn't sure about ${s.uncertainCount} transaction${s.uncertainCount === 1 ? "" : "s"} and used its best guess — adjust the totals if they look off.`,
            s.leftOut &&
              `Left out ${formatCurrency(s.leftOut.amount)} of deposits that look like the money from ${s.leftOut.from} you already recorded under Rollovers.`,
            s.balanceTooLate
              ? "Ending balance: SimpleFIN's latest balance is from after December 31, so this one was kept."
              : s.suggested.endingBalance === null &&
                "Ending balance: not every part of this account is linked — kept the snapshot.",
            kept && "Kept the figures you'd already edited.",
          ]
            .filter(Boolean)
            .join(" "),
        );
        // Figures from the paycheck setup are estimates, to confirm against a statement.
        const estimatedNow = new Set(r.estimatedFields);
        if (s.estimate || a.estimated) {
          if (untouched("employeeContrib", r.employeeContrib))
            estimatedNow.add("employeeContrib");
          if (untouched("employerContributions", r.employerContributions))
            estimatedNow.add("employerContributions");
        }
        return {
          ...r,
          estimatedFields: PERF_FIELDS.filter((f) => estimatedNow.has(f)),
          employeeContrib: fill("employeeContrib", s.suggested.employeeContrib),
          employerContributions: fill(
            "employerContributions",
            s.suggested.employerContributions,
          ),
          distributions: fill("distributions", s.suggested.distributions),
          rollovers: fill("rollovers", s.suggested.rollovers),
          fees: fill("fees", s.suggested.fees),
          endingBalance:
            s.suggested.endingBalance !== null &&
            untouched("endingBalance", r.endingBalance)
              ? s.suggested.endingBalance.toFixed(2)
              : shownEnding,
        };
      }),
    );
    setFillNotes(notes);
    setFill(record);
    setEndingBalanceSource("manual");
  };

  const handleSave = () => {
    if (!rows) return;
    const accounts = rows.map((r) => {
      const endBalance = getEndingBalance(r);
      const gainLoss = r.gainLossOverride
        ? parseFloat(r.yearlyGainLoss) || 0
        : getComputedGainLoss(r);
      const totalContributions = (
        (parseFloat(r.employeeContrib) || 0) +
        (parseFloat(r.employerContributions) || 0)
      ).toFixed(2);
      return {
        id: r.accountPerformanceId,
        beginningBalance: (parseFloat(r.beginningBalance) || 0).toFixed(2),
        estimatedFields: r.estimatedFields,
        note: r.note,
        totalContributions,
        employerContributions: r.employerContributions,
        distributions: r.distributions,
        rollovers: r.rollovers,
        fees: r.fees,
        endingBalance: endBalance.toFixed(2),
        yearlyGainLoss: gainLoss.toFixed(2),
      };
    });
    // A row typed over after the fill runs through today, not through the fill's day.
    const asFilled = rows.flatMap((r) => {
      const f = fill?.filled[r.accountPerformanceId];
      return f &&
        (parseFloat(r.employeeContrib) || 0) === f.employee &&
        (parseFloat(r.employerContributions) || 0) === f.employer
        ? [[r.accountPerformanceId, f.through] as const]
        : [];
    });
    batchMutation.mutate({
      accounts,
      simplefinFill: fill
        ? {
            year: fill.year,
            counted: fill.counted,
            filled: Object.fromEntries(asFilled),
          }
        : undefined,
    });
  };

  const currentRows = rows ?? [];
  const withMatch = new Set(
    found?.accounts
      .filter((a) => a.planHasMatch)
      .map((a) => a.accountPerformanceId),
  );

  const groups = new Map<string, UpdateFormRow[]>();
  for (const row of currentRows) {
    if (!groups.has(row.institution)) groups.set(row.institution, []);
    groups.get(row.institution)!.push(row);
  }
  const sortedGroups = Array.from(groups.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  );

  const totalGainLoss = currentRows.reduce((sum, r) => {
    const gl = r.gainLossOverride
      ? parseFloat(r.yearlyGainLoss) || 0
      : getComputedGainLoss(r);
    return sum + gl;
  }, 0);

  const snapshotDate = yearSnap?.snapshot.snapshotDate ?? null;
  const saveLabel = closing ? "Save and continue" : "Save Update";
  if (!rows) {
    return <p className="text-muted text-sm">Loading snapshot data...</p>;
  }

  return (
    <div className="space-y-4">
      {found && found.accounts.length > 0 && (
        <div className="rounded bg-blue-50 p-2 text-xs text-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {fill
                ? "Filled from SimpleFIN — check each figure, then save."
                : "Add what SimpleFIN has seen since these figures were last updated."}
            </span>
            {!fill && (
              <button
                type="button"
                onClick={fillFromSimplefin}
                className="rounded bg-blue-600 px-2 py-0.5 text-white hover:bg-blue-700"
              >
                Fill from SimpleFIN
              </button>
            )}
          </div>
        </div>
      )}

      {/* Ending balance source toggle */}
      <div className="flex items-center gap-4 text-sm">
        <span className="text-muted font-medium">Ending Balance Source:</span>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="radio"
            name="endingBalanceSource"
            checked={endingBalanceSource === "snapshot"}
            onChange={() => setEndingBalanceSource("snapshot")}
            className="accent-blue-600"
          />
          <span>
            From {currentYear}&apos;s last snapshot
            {snapshotDate && (
              <span className="text-faint ml-1">({snapshotDate})</span>
            )}
          </span>
        </label>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="radio"
            name="endingBalanceSource"
            checked={endingBalanceSource === "manual"}
            onChange={() => setEndingBalanceSource("manual")}
            className="accent-blue-600"
          />
          <span>Manual Entry</span>
        </label>
      </div>

      {/* Account groups — one section per institution */}
      {sortedGroups.map(([institution, groupRows]) => {
        const groupGainLoss = groupRows.reduce((sum, r) => {
          const gl = r.gainLossOverride
            ? parseFloat(r.yearlyGainLoss) || 0
            : getComputedGainLoss(r);
          return sum + gl;
        }, 0);

        return (
          <div key={institution} className="mb-2">
            {/* Institution header */}
            <div className="border-strong mb-3 flex items-baseline justify-between border-b-2 pb-1.5">
              <span className="text-primary text-sm font-semibold">
                {institution}
              </span>
              <span
                className={`text-xs font-medium ${groupGainLoss >= 0 ? "text-green-600" : "text-red-600"}`}
              >
                Gain/Loss: {formatCurrency(groupGainLoss)}
              </span>
            </div>

            {/* Account rows */}
            {groupRows.map((row) => (
              <AccountFormRow
                key={row.accountPerformanceId}
                row={row}
                endingBalanceSource={endingBalanceSource}
                snapshotDate={snapshotDate}
                computedGainLoss={getComputedGainLoss(row)}
                effectiveEndingBalance={getEndingBalance(row)}
                fillNote={fillNotes.get(row.accountPerformanceId) ?? null}
                planHasMatch={withMatch.has(row.accountPerformanceId)}
                onFieldChange={updateRow}
              />
            ))}
          </div>
        );
      })}

      {/* Total */}
      <div className="border-strong flex items-baseline justify-between border-t-2 pt-2">
        <span className="font-semibold">Total Gain/Loss</span>
        <span
          className={`font-bold ${totalGainLoss >= 0 ? "text-green-600" : "text-red-600"}`}
        >
          {formatCurrency(totalGainLoss)}
        </span>
      </div>

      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="text-muted hover:text-primary border-strong rounded border px-3 py-1.5 text-sm"
        >
          {closing ? "Back" : "Cancel"}
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={batchMutation.isPending || currentRows.length === 0}
          className="rounded bg-blue-600 px-4 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {batchMutation.isPending ? "Saving..." : saveLabel}
        </button>
      </div>

      {batchMutation.isError && (
        <p className="text-sm text-red-600">
          Error: {batchMutation.error.message}
        </p>
      )}
    </div>
  );
}

/** Where the year starts for an account added during it, and the other start in one click: only the
 *  household knows whether it was opened that year. Gone once another start is typed. */
function FirstBalanceNote({
  beginning,
  first,
  startAt,
}: {
  beginning: number;
  first: UpdateFormRow["firstBalance"];
  startAt: (balance: number) => void;
}) {
  if (!first || first.balance === 0) return null;
  if (beginning !== 0 && beginning !== first.balance) return null;
  const says = firstBalanceSays(first, beginning === 0);
  return (
    <p className="text-caption text-muted mb-1">
      {says.start}{" "}
      <Button
        type="button"
        variant="secondary"
        size="xs"
        onClick={() => startAt(beginning === 0 ? first.balance : 0)}
      >
        {says.change}
      </Button>
    </p>
  );
}

/** Individual account row within the form. */
function AccountFormRow({
  row,
  endingBalanceSource,
  snapshotDate,
  computedGainLoss,
  effectiveEndingBalance,
  fillNote,
  planHasMatch,
  onFieldChange,
}: {
  row: UpdateFormRow;
  endingBalanceSource: EndingBalanceSource;
  snapshotDate: string | null;
  computedGainLoss: number;
  effectiveEndingBalance: number;
  fillNote: string | null;
  planHasMatch: boolean;
  onFieldChange: (
    id: number,
    field: keyof UpdateFormRow,
    value: string | boolean | PerfField[],
  ) => void;
}) {
  const id = row.accountPerformanceId;
  const gainLoss = row.gainLossOverride
    ? parseFloat(row.yearlyGainLoss) || 0
    : computedGainLoss;

  const displayCfg = getDisplayConfig(row.accountType ?? "", row.subType);
  const tips = performanceTips(row.accountType, row.subType);
  return (
    <div className="border-subtle mb-3 border-b pb-3 last:mb-0 last:border-b-0 last:pb-0">
      {/* Account name */}
      <div className="mb-2 flex items-center gap-2">
        <span className="h-4 w-0.5 flex-shrink-0 rounded-full bg-blue-500" />
        <span className="text-primary text-sm font-semibold">
          {row.displayName}
        </span>
      </div>

      {fillNote && <p className="text-caption text-muted mb-1">{fillNote}</p>}

      {tips.length > 0 && (
        <details className="text-caption text-muted mb-2">
          <summary className="cursor-pointer select-none">
            Tips for this account
          </summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </details>
      )}

      {/* Flow fields — one row */}
      <div className="mb-1 grid grid-cols-3 gap-2 sm:grid-cols-6">
        <CompactCurrencyField
          field="beginningBalance"
          value={row.beginningBalance}
          originalValue={row.original.beginningBalance}
          onChange={(v) => onFieldChange(id, "beginningBalance", v)}
        />
        <CompactCurrencyField
          field="employeeContrib"
          value={row.employeeContrib}
          originalValue={row.original.employeeContrib}
          onChange={(v) => onFieldChange(id, "employeeContrib", v)}
        />
        <CompactCurrencyField
          field="employerContributions"
          value={row.employerContributions}
          originalValue={row.original.employerContributions}
          onChange={(v) => onFieldChange(id, "employerContributions", v)}
          note={
            planHasMatch && !parseFloat(row.employerContributions)
              ? EMPLOYER_PART_MISSING
              : null
          }
        />
        <CompactCurrencyField
          field="distributions"
          value={row.distributions}
          originalValue={row.original.distributions}
          onChange={(v) => onFieldChange(id, "distributions", v)}
        />
        <CompactCurrencyField
          field="rollovers"
          value={row.rollovers}
          originalValue={row.original.rollovers}
          onChange={(v) => onFieldChange(id, "rollovers", v)}
        />
        <CompactCurrencyField
          field="fees"
          value={row.fees}
          originalValue={row.original.fees}
          onChange={(v) => onFieldChange(id, "fees", v)}
        />
      </div>
      {row.previousEnding !== null &&
        (parseFloat(row.beginningBalance) || 0) !== row.previousEnding && (
          <p className="text-caption mb-1 text-amber-700">
            Last year ended at {formatCurrency(row.previousEnding)} — this year
            usually starts there.{" "}
            <button
              type="button"
              onClick={() =>
                onFieldChange(
                  id,
                  "beginningBalance",
                  row.previousEnding!.toFixed(2),
                )
              }
              className="text-blue-600 underline hover:text-blue-800"
            >
              Use that
            </button>
          </p>
        )}
      <FirstBalanceNote
        beginning={parseFloat(row.beginningBalance)}
        first={row.firstBalance}
        startAt={(balance) =>
          onFieldChange(id, "beginningBalance", balance.toFixed(2))
        }
      />
      {/* Total contributions read-only display */}
      <div className="text-caption text-muted mb-2">
        Total Contributions:{" "}
        <span className="text-primary font-medium">
          {formatCurrency(
            (parseFloat(row.employeeContrib) || 0) +
              (parseFloat(row.employerContributions) || 0),
          )}
        </span>
      </div>

      <details
        className="text-caption text-muted mb-2"
        open={row.note !== "" || row.estimatedFields.length > 0}
      >
        <summary className="cursor-pointer select-none">
          Note &amp; estimates
          {row.estimatedFields.length > 0 &&
            ` · ${row.estimatedFields.length} estimated`}
        </summary>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {PERF_FIELDS.map((f) => {
            const on = row.estimatedFields.includes(f);
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  onFieldChange(
                    id,
                    "estimatedFields",
                    on
                      ? row.estimatedFields.filter((x) => x !== f)
                      : PERF_FIELDS.filter(
                          (x) => x === f || row.estimatedFields.includes(x),
                        ),
                  )
                }
                className={`rounded-full border px-2 py-0.5 ${
                  on
                    ? "border-amber-400 bg-amber-100 text-amber-800"
                    : "border-default"
                }`}
              >
                {on ? "≈ " : ""}
                {PERF_FIELD_HELP[f].label}
              </button>
            );
          })}
        </div>
        <textarea
          value={row.note}
          maxLength={PERF_NOTE_MAX}
          rows={2}
          aria-label={`Note for ${row.displayName}`}
          placeholder="Where these figures came from, anything to check at year end"
          onChange={(e) => onFieldChange(id, "note", e.target.value)}
          className="border-default text-primary mt-1 w-full rounded border px-2 py-1 text-xs"
        />
      </details>

      {/* Ending balance + gain/loss summary */}
      <div className="flex items-center gap-4 text-sm">
        {/* Ending balance */}
        <div className="flex items-center gap-1.5">
          <span className="text-muted text-xs">Ending Bal:</span>
          {endingBalanceSource === "snapshot" &&
          row.snapshotEndingBalance !== null ? (
            <span className="text-xs font-medium">
              {formatCurrency(row.snapshotEndingBalance)}
              {snapshotDate && (
                <span className="text-faint text-caption ml-1">
                  ({snapshotDate})
                </span>
              )}
            </span>
          ) : endingBalanceSource === "snapshot" &&
            row.snapshotEndingBalance === null ? (
            <span className="flex items-center gap-1.5">
              <div className="border-default flex items-center rounded border focus-within:ring-1 focus-within:ring-blue-500">
                <span className="text-muted pl-1.5 text-xs select-none">$</span>
                <input
                  aria-label={`Ending balance for ${row.displayName}`}
                  type="number"
                  step="0.01"
                  value={row.endingBalance}
                  onChange={(e) =>
                    onFieldChange(id, "endingBalance", e.target.value)
                  }
                  className="text-primary focus-visible:ring-offset-surface-primary w-24 rounded bg-transparent px-1 py-0.5 text-right text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1"
                />
              </div>
              <span className="text-caption text-amber-600">(no snapshot)</span>
            </span>
          ) : (
            <div className="border-default flex items-center rounded border focus-within:ring-1 focus-within:ring-blue-500">
              <span className="text-muted pl-1.5 text-xs select-none">$</span>
              <input
                aria-label={`Ending balance for ${row.displayName}`}
                type="number"
                step="0.01"
                value={row.endingBalance}
                onChange={(e) =>
                  onFieldChange(id, "endingBalance", e.target.value)
                }
                className="text-primary focus-visible:ring-offset-surface-primary w-24 rounded bg-transparent px-1 py-0.5 text-right text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1"
              />
            </div>
          )}
          <Was
            before={row.original.endingBalance}
            now={effectiveEndingBalance}
          />
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-muted text-xs">Gain/Loss:</span>
          {row.gainLossOverride ? (
            <>
              <div className="border-default flex items-center rounded border focus-within:ring-1 focus-within:ring-blue-500">
                <span className="text-muted pl-1.5 text-xs select-none">$</span>
                <input
                  aria-label={`Gain/loss for ${row.displayName}`}
                  type="number"
                  step="0.01"
                  value={row.yearlyGainLoss}
                  onChange={(e) =>
                    onFieldChange(id, "yearlyGainLoss", e.target.value)
                  }
                  className="text-primary focus-visible:ring-offset-surface-primary w-24 rounded bg-transparent px-1 py-0.5 text-right text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1"
                />
              </div>
              <span className="text-caption text-amber-600 italic">manual</span>
              <button
                type="button"
                onClick={() => onFieldChange(id, "gainLossOverride", false)}
                className="text-caption text-blue-600 hover:text-blue-800"
              >
                reset
              </button>
            </>
          ) : (
            <>
              <span
                className={`text-sm font-semibold tabular-nums ${gainLoss >= 0 ? "text-green-600" : "text-red-600"}`}
              >
                {formatCurrency(gainLoss)}
              </span>
              <button
                type="button"
                onClick={() => {
                  onFieldChange(
                    id,
                    "yearlyGainLoss",
                    computedGainLoss.toFixed(2),
                  );
                  onFieldChange(id, "gainLossOverride", true);
                }}
                className="text-faint hover:text-muted"
                title="Enter the value yourself"
              >
                <svg
                  aria-hidden="true"
                  className="h-3.5 w-3.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                  />
                </svg>
              </button>
            </>
          )}
          <Was before={row.original.yearlyGainLoss} now={gainLoss} />
          {displayCfg.employerContribKind === "discount" && (
            <HelpTip
              text={`${formatCurrency(
                combineCashBasisGainLoss(
                  gainLoss,
                  parseFloat(row.employerContributions) || 0,
                ),
              )} ${CASH_BASIS_HELP}`}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** Small labeled currency input with $ prefix, zero-value dimming, and "was" hint. */
function CompactCurrencyField({
  field,
  value,
  originalValue,
  onChange,
  note = null,
}: {
  field: PerfField;
  value: string;
  originalValue: number;
  onChange: (value: string) => void;
  /** A line under the field. */
  note?: string | null;
}) {
  const numValue = parseFloat(value) || 0;
  const isZero = numValue === 0 && originalValue === 0;
  const changed = numValue !== originalValue;
  const id = useId();

  return (
    <div>
      <label
        htmlFor={`${id}-field`}
        className="text-caption text-muted mb-0.5 block font-medium"
      >
        {PERF_FIELD_HELP[field].label}
        <HelpTip text={PERF_FIELD_HELP[field].help} />
      </label>
      <div
        className={`border-default flex items-center rounded border transition-opacity focus-within:ring-1 focus-within:ring-blue-500 ${isZero ? "opacity-40 focus-within:opacity-100" : ""}`}
      >
        <span className="text-muted pl-1.5 text-xs select-none">$</span>
        <input
          id={`${id}-field`}
          aria-describedby={note ? `${id}-note` : undefined}
          type="number"
          step="0.01"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="text-primary focus-visible:ring-offset-surface-primary min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-right text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1"
        />
      </div>
      {changed && originalValue !== 0 && (
        <div className="text-caption text-faint text-right">
          was {formatCurrency(originalValue)}
        </div>
      )}
      {note && (
        <p id={`${id}-note`} className="text-caption text-muted mt-0.5">
          {note}
        </p>
      )}
    </div>
  );
}
