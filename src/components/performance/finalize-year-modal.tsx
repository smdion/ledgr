"use client";

import React from "react";
import { Modal, ModalCancel } from "@/components/ui/modal";
import { missingLinkedWarnings } from "@/lib/config/close-year-words";
import {
  CategoryTotals,
  figuresToLookAt,
  FiguresToLookAt,
} from "./close-year-review";
import type { AccountRow, CategoryAnnualRow } from "./types";
import { RowDifferences } from "./row-difference";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { WarningBox } from "@/components/ui/warning-lines";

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

export function FinalizeYearModal({
  year,
  rows,
  accounts = [],
  onConfirm,
  onCancel,
  isPending,
  refusal,
}: FinalizeYearModalProps) {
  const figures = trpc.performance.getYearCloseFigures.useQuery({ year });
  const leftOut = leftOutWarnings(figures);
  const anyway =
    figuresToLookAt(accounts).length || figures.data?.loanNotes.length
      ? " anyway"
      : "";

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
      <FiguresToLookAt accounts={accounts} year={year} />

      <div className="px-6 py-4">
        <CategoryTotals rows={rows} />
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
