"use client";

/** What the Tax Data tab does to a whole year: add it (the "+ Year" form, and the panel a table
 *  shows for a year it lacks) and delete it. */
import { useState, type ReactNode } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { FormError } from "@/components/ui/form-error";
import { TextAction } from "@/components/ui/text-action";
import { FormInput } from "@/components/forms/form-input";

/** Add or complete a year: every figure it lacks is copied forward, in all four tables. */
export function useAddTaxYear() {
  const utils = trpc.useUtils();
  return trpc.settings.taxData.addYear.useMutation({
    onSuccess: () => utils.settings.invalidate(),
  });
}

/** In place of a table, for a year it has no rows for. */
export function AddYearPanel({
  message,
  admin,
  year,
}: {
  message: ReactNode;
  admin: boolean;
  year: number;
}) {
  const addYear = useAddTaxYear();
  return (
    <div className="rounded-lg border border-dashed p-4 text-center">
      <p className="text-muted mb-3 text-sm">{message}</p>
      <FormError error={addYear.error} className="mb-3" />
      {admin && (
        <Button
          size="sm"
          onClick={() => addYear.mutate({ year })}
          disabled={addYear.isPending}
          className="!font-normal"
        >
          Add {year}
        </Button>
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

/** Deletes a year from every table, once confirmed: a year is whole, or it isn't stored. */
export function DeleteYear({ year }: { year: number }) {
  const utils = trpc.useUtils();
  const [confirming, setConfirming] = useState(false);
  const deleteYear = trpc.settings.taxData.deleteYear.useMutation({
    onSuccess: () => utils.settings.invalidate(),
  });
  if (!confirming)
    return (
      <TextAction tone="danger" onClick={() => setConfirming(true)}>
        Delete {year}
      </TextAction>
    );
  return (
    <Callout tone="error">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          Delete all {year} tax data? This cannot be undone.
        </span>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConfirming(false)}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => deleteYear.mutate({ year })}
            disabled={deleteYear.isPending}
          >
            Delete
          </Button>
        </div>
      </div>
      <FormError error={deleteYear.error} className="mt-2" />
    </Callout>
  );
}
