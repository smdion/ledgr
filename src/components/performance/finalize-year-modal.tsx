"use client";

import React from "react";
import { Modal, ModalCancel } from "@/components/ui/modal";
import { accountDisplayName, formatCurrency } from "@/lib/utils/format";
import { describeCheck, PERF_FIELD_HELP } from "@/lib/config/performance-help";
import {
  isRollupCategory,
  PERF_CATEGORY_DISPLAY_ORDER,
  PERF_CATEGORY_RETIREMENT,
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

type FinalizeYearModalProps = {
  year: number;
  rows: CategoryAnnualRow[];
  /** The year's account rows — their open checks are listed before locking. */
  accounts?: AccountRow[];
  onConfirm: () => void;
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
  const leftOut = leftOutWarnings(figures);
  const anyway =
    toLookAt.length || figures.data?.loanNotes.length ? " anyway" : "";
  const order: readonly string[] = PERF_CATEGORY_DISPLAY_ORDER;
  const shown = [...rows].sort(
    (a, b) => order.indexOf(a.category) - order.indexOf(b.category),
  );

  return (
    <Modal
      onClose={onCancel}
      label={`Finalize ${year}`}
      busy={isPending}
      className="bg-surface-primary mx-4 max-h-[85vh] w-full max-w-4xl overflow-auto rounded-lg border shadow-xl"
    >
      <div className="bg-surface-primary sticky top-0 flex items-center justify-between border-b px-6 py-4">
        <h2 className="text-primary text-lg font-semibold">Finalize {year}</h2>
        <p className="text-muted text-sm">Review the figures before locking</p>
      </div>
      <WarningBox warnings={leftOut} className="mx-6 mt-4" />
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
              {shown.map((row) => (
                <th
                  key={row.category}
                  className="text-muted px-3 py-2 text-right font-medium"
                >
                  {row.category}
                  <UncountedNote row={row} />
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
                {shown.map((row) => (
                  <td
                    key={row.category}
                    className={`px-3 py-2 text-right ${row[key] < 0 ? "text-red-600" : "text-primary"}`}
                  >
                    {formatCurrency(row[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-surface-primary sticky bottom-0 flex flex-wrap justify-end gap-3 border-t px-6 py-4">
        {refusal && (
          <p role="alert" className="w-full text-sm text-red-600">
            {refusal}
          </p>
        )}
        <ModalCancel>
          <button className="text-muted hover:bg-surface-elevated rounded-md px-4 py-2 text-sm transition-colors">
            Cancel
          </button>
        </ModalCancel>
        <button
          onClick={onConfirm}
          disabled={isPending || figures.isLoading}
          className="rounded-md bg-amber-600 px-4 py-2 text-sm text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
        >
          {isPending ? "Finalizing..." : `Finalize ${year}${anyway}`}
        </button>
      </div>
    </Modal>
  );
}
