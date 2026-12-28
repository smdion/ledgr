"use client";

/** The tax-data editors' empty-year panel (copy a year forward, then add it),
 *  the Tax Data tab's new-year form and the delete-year confirmation bar. */
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { FormInput } from "@/components/forms/form-input";

type AddYearPanelProps = {
  message: ReactNode;
  admin: boolean;
  year: number;
  years: number[];
  copyFrom: number | null;
  onCopyFromChange: (year: number | null) => void;
  /** A first option that copies nothing; without it a year is required. */
  noneLabel?: string;
  onAdd: () => void;
};

export function AddYearPanel({
  message,
  admin,
  year,
  years,
  copyFrom,
  onCopyFromChange,
  noneLabel,
  onAdd,
}: AddYearPanelProps) {
  return (
    <div className="rounded-lg border border-dashed p-4 text-center">
      <p className="text-muted mb-3 text-sm">{message}</p>
      {admin && (
        <div className="flex items-center justify-center gap-3">
          {years.length > 0 && (
            <label className="text-secondary text-sm">
              Copy from:
              <select
                value={copyFrom ?? ""}
                onChange={(e) =>
                  onCopyFromChange(
                    e.target.value ? parseInt(e.target.value) : null,
                  )
                }
                className="ml-2 rounded border px-2 py-1 text-sm"
              >
                {noneLabel !== undefined && (
                  <option value="">{noneLabel}</option>
                )}
                {years.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button size="sm" onClick={onAdd} className="!font-normal">
            Add {year}
          </Button>
        </div>
      )}
    </div>
  );
}

/** The Tax Data tab's "+ Year" form: a year to add, copied from the latest figures. */
export function NewYearForm({
  year,
  onYearChange,
  onAdd,
  isPending,
  onCancel,
}: {
  year: string;
  onYearChange: (year: string) => void;
  onAdd: () => void;
  isPending: boolean;
  onCancel: () => void;
}) {
  return (
    <Callout tone="info">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-secondary text-sm">
          Year:
          <FormInput
            type="number"
            value={year}
            onChange={(e) => onYearChange(e.target.value)}
            className="ml-2 !w-20"
          />
        </label>
        <Button size="sm" onClick={onAdd} disabled={isPending}>
          Add
        </Button>
        <span className="text-muted">
          Copies the latest figures forward, to check
        </span>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Callout>
  );
}

type DeleteYearConfirmProps = {
  message: ReactNode;
  onDelete: () => void;
  onCancel: () => void;
};

export function DeleteYearConfirm({
  message,
  onDelete,
  onCancel,
}: DeleteYearConfirmProps) {
  return (
    <Callout tone="error" className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">{message}</span>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete}>
            Delete
          </Button>
        </div>
      </div>
    </Callout>
  );
}
