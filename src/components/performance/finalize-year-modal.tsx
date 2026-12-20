"use client";

import React, { useState } from "react";
import { Modal, ModalCancel } from "@/components/ui/modal";
import { accountDisplayName, formatCurrency } from "@/lib/utils/format";
import { describeCheck, PERF_FIELD_HELP } from "@/lib/config/performance-help";
import {
  isRollupCategory,
  PERF_CATEGORY_DISPLAY_ORDER,
  PERF_CATEGORY_RETIREMENT,
  type PerfCategory,
} from "@/lib/config/display-labels";
import { missingLinkedWarnings } from "@/lib/config/close-year-words";
import { openChecks } from "@/lib/pure/investments/performance-checks";
import type { AccountRow, AnnualRow, CategoryAnnualRow } from "./types";
import { RowDifferences } from "./row-difference";
import { UncountedNote } from "./uncounted-note";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { WarningBox } from "@/components/ui/warning-lines";

/** The rows finalizing takes: the year's account-type categories. */
export function finalizableRows(
  rows: readonly AnnualRow[],
  year: number,
): CategoryAnnualRow[] {
  const out: CategoryAnnualRow[] = [];
  for (const r of rows)
    // The Retirement check narrows the row's type; isRollupCategory leaves out Portfolio too.
    if (
      r.category !== PERF_CATEGORY_RETIREMENT &&
      r.year === year &&
      !isRollupCategory(r.category)
    )
      out.push(r);
  return out;
}

type CategoryOverride = {
  category: PerfCategory;
  beginningBalance: string;
  totalContributions: string;
  yearlyGainLoss: string;
  endingBalance: string;
  employerContributions: string;
  distributions: string;
  fees: string;
  rollovers: string;
  lifetimeGains: string;
  lifetimeContributions: string;
  lifetimeMatch: string;
};

type FinalizeYearModalProps = {
  year: number;
  rows: CategoryAnnualRow[];
  /** The year's account rows — their open checks are listed before locking. */
  accounts?: AccountRow[];
  onConfirm: (overrides: CategoryOverride[]) => void;
  onCancel: () => void;
  isPending: boolean;
  /** Why the server refused the last try. Shown here, because the dialog covers messages. */
  refusal?: string | null;
};

const FIELDS = [
  { key: "beginningBalance", label: "Beginning Balance" },
  { key: "totalContributions", label: "Total Contributions" },
  { key: "employerContributions", label: "Employer Match" },
  { key: "distributions", label: "Distributions" },
  { key: "rollovers", label: "Rollovers" },
  { key: "fees", label: "Fees" },
  { key: "yearlyGainLoss", label: "Gain/Loss" },
  { key: "endingBalance", label: "Ending Balance" },
  { key: "lifetimeGains", label: "Lifetime Gains" },
  { key: "lifetimeContributions", label: "Lifetime Contributions" },
  { key: "lifetimeMatch", label: "Lifetime Match" },
] as const;

type FieldKey = (typeof FIELDS)[number]["key"];

const isNumber = (typed: string) =>
  typed.trim() !== "" && Number.isFinite(Number(typed));

/** Why the year can't be finalized: each typed figure that isn't a number, which it waits for,
 *  else the server's refusal. */
function CannotFinalizeNote({
  notNumbers,
  refusal,
}: {
  notNumbers: string[];
  refusal: string | null | undefined;
}) {
  const note =
    notNumbers.length > 0 ? `Not a number: ${notNumbers.join("; ")}` : refusal;
  if (!note) return null;
  return (
    <p role="alert" className="w-full text-sm text-red-600">
      {note}
    </p>
  );
}

/** Names each loan and linked account the year's net worth leaves out. */
function leftOutWarnings(figures: {
  data?: RouterOutputs["performance"]["getYearCloseFigures"];
  isError: boolean;
}): string[] {
  // A failed refetch keeps the last good answer, so a loan already known stays named.
  return [
    ...(figures.data
      ? [
          ...figures.data.loanNotes,
          ...missingLinkedWarnings(figures.data.missing),
        ]
      : []),
    ...(figures.isError
      ? ["Couldn't check for loans that net worth leaves out."]
      : []),
  ];
}

/** A category's figure, opened for editing on click. Text that isn't a number
 *  shows as typed, never as $0. */
function FigureButton({
  typed,
  onEdit,
}: {
  typed: string;
  onEdit: () => void;
}) {
  const amount = isNumber(typed) ? Number(typed) : null;
  const tone = amount === null || amount < 0 ? "text-red-600" : "text-primary";
  return (
    <button
      onClick={onEdit}
      className={`w-full rounded px-2 py-1 text-right transition-colors hover:bg-blue-50 ${tone}`}
    >
      {amount === null ? typed.trim() || "Blank" : formatCurrency(amount)}
    </button>
  );
}

/** Accounts with an open check or a figure still estimated. Finalizing
 *  doesn't clear estimate marks: only confirming them does. */
function figuresToLookAt(accounts: AccountRow[]) {
  return accounts
    .map((a) => ({
      a,
      open: openChecks(a.checks),
      estimated: a.estimatedFields ?? [],
    }))
    .filter((x) => x.open.length > 0 || x.estimated.length > 0);
}

export function FinalizeYearModal({
  year,
  rows,
  accounts = [],
  onConfirm,
  onCancel,
  isPending,
  refusal,
}: FinalizeYearModalProps) {
  const toLookAt = figuresToLookAt(accounts);
  const figures = trpc.performance.getYearCloseFigures.useQuery({ year });
  const anyway =
    toLookAt.length || figures.data?.loanNotes.length ? " anyway" : "";
  const [values, setValues] = useState<
    Record<string, Record<FieldKey, string>>
  >(() => {
    const init: Record<string, Record<FieldKey, string>> = {};
    for (const row of rows) {
      init[row.category] = {
        beginningBalance: row.beginningBalance.toFixed(2),
        totalContributions: row.totalContributions.toFixed(2),
        yearlyGainLoss: row.yearlyGainLoss.toFixed(2),
        endingBalance: row.endingBalance.toFixed(2),
        employerContributions: row.employerContributions.toFixed(2),
        distributions: row.distributions.toFixed(2),
        rollovers: row.rollovers.toFixed(2),
        fees: row.fees.toFixed(2),
        lifetimeGains: row.lifetimeGains.toFixed(2),
        lifetimeContributions: row.lifetimeContributions.toFixed(2),
        lifetimeMatch: row.lifetimeMatch.toFixed(2),
      };
    }
    return init;
  });

  const [editingCell, setEditingCell] = useState<{
    cat: string;
    field: FieldKey;
  } | null>(null);

  const categories = rows
    .map((r) => r.category)
    .sort((a, b) => {
      const order: readonly string[] = PERF_CATEGORY_DISPLAY_ORDER;
      return order.indexOf(a) - order.indexOf(b);
    });

  const notNumbers = categories.flatMap((category) =>
    FIELDS.filter((f) => !isNumber(values[category]![f.key])).map(
      (f) => `${f.label}, ${category}`,
    ),
  );

  const handleConfirm = () =>
    onConfirm(
      categories.map((category) => ({ category, ...values[category]! })),
    );

  const updateValue = (cat: string, field: FieldKey, val: string) =>
    setValues((prev) => ({
      ...prev,
      [cat]: { ...prev[cat]!, [field]: val },
    }));

  return (
    <Modal
      onClose={onCancel}
      label={`Finalize ${year}`}
      busy={isPending}
      className="bg-surface-primary mx-4 max-h-[85vh] w-full max-w-4xl overflow-auto rounded-lg border shadow-xl"
    >
      <div className="bg-surface-primary sticky top-0 flex items-center justify-between border-b px-6 py-4">
        <h2 className="text-primary text-lg font-semibold">Finalize {year}</h2>
        <p className="text-muted text-sm">
          Review and adjust values before locking
        </p>
      </div>
      <WarningBox warnings={leftOutWarnings(figures)} className="mx-6 mt-4" />
      <RowDifferences accounts={accounts} />
      {toLookAt.length > 0 && (
        <div className="mx-6 mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">
            Before you lock {year}: figures to look at
          </p>
          <ul className="mt-1 list-disc pl-5">
            {toLookAt.map(({ a, open, estimated }) => (
              <li key={a.id}>
                <span className="font-medium">
                  {accountDisplayName({
                    ...a,
                    accountType: a.accountType ?? undefined,
                  })}
                </span>
                :{" "}
                {[
                  ...open.map((c) => describeCheck(c).title),
                  estimated.length > 0 &&
                    `still estimated: ${estimated
                      .map((f) => PERF_FIELD_HELP[f].label)
                      .join(", ")}`,
                ]
                  .filter(Boolean)
                  .join("; ")}
              </li>
            ))}
          </ul>
          <p className="mt-1">
            Fix them in the table, accept a gap that&apos;s on purpose, or
            confirm an estimate (click the mark next to the account). Once
            locked, a correction to {year} carries into later years.
          </p>
        </div>
      )}

      <div className="px-6 py-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="text-muted w-40 py-2 pr-4 text-left font-medium">
                Field
              </th>
              {categories.map((cat) => (
                <th
                  key={cat}
                  className="text-muted px-3 py-2 text-right font-medium"
                >
                  {cat}
                  <UncountedNote row={rows.find((r) => r.category === cat)} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FIELDS.map(({ key, label }) => (
              <tr
                key={key}
                className={`border-subtle border-b ${key.startsWith("lifetime") ? "bg-surface-sunken" : ""}`}
              >
                <td className="text-muted py-2 pr-4 font-medium">{label}</td>
                {categories.map((cat) => {
                  const val = values[cat]?.[key] ?? "0";
                  const isEditing =
                    editingCell?.cat === cat && editingCell.field === key;
                  return (
                    <td key={cat} className="px-3 py-1 text-right">
                      {isEditing ? (
                        <input
                          aria-label={`${label}, ${cat}`}
                          type="text"
                          autoFocus
                          value={val}
                          onChange={(e) =>
                            updateValue(cat, key, e.target.value)
                          }
                          onBlur={() => setEditingCell(null)}
                          onKeyDown={(e) => {
                            // Escape ends the cell's edit, not the dialog.
                            if (e.key === "Escape") e.preventDefault();
                            if (e.key === "Enter" || e.key === "Escape")
                              setEditingCell(null);
                          }}
                          className="w-full rounded border border-blue-400 px-2 py-1 text-right text-sm focus:ring-1 focus:ring-blue-500 focus:outline-none"
                        />
                      ) : (
                        <FigureButton
                          typed={val}
                          onEdit={() => setEditingCell({ cat, field: key })}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-surface-primary sticky bottom-0 flex flex-wrap justify-end gap-3 border-t px-6 py-4">
        <CannotFinalizeNote notNumbers={notNumbers} refusal={refusal} />
        <ModalCancel>
          <button className="text-muted hover:bg-surface-elevated rounded-md px-4 py-2 text-sm transition-colors">
            Cancel
          </button>
        </ModalCancel>
        <button
          onClick={handleConfirm}
          disabled={isPending || figures.isLoading || notNumbers.length > 0}
          className="rounded-md bg-amber-600 px-4 py-2 text-sm text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
        >
          {isPending ? "Finalizing..." : `Finalize ${year}${anyway}`}
        </button>
      </div>
    </Modal>
  );
}
