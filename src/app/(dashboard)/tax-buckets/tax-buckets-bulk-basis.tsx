import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { useToday } from "@/lib/hooks/use-today";
import { hasEditableRothBasis } from "./roth-basis-editable";
import { AccountEntry, bucketTaxTypeLabel } from "./tax-buckets-account-row";
import { BulkBasisGroups, type BulkRow } from "./tax-buckets-bulk-groups";
import {
  basisEntryOf,
  enteredBasis,
  type BasisEntry,
} from "@/lib/pure/accounts/basis-entry";

/** A row as read (`loaded`, null when not stored yet) and as edited. */
type FormRow = BulkRow & { loaded: BasisEntry | null };

/** Every account with an editable Roth basis, grouped, with one Save. */
export function BulkRothBasisForm({
  accounts,
  onSave,
  isSaving,
  error,
}: {
  accounts: AccountEntry[];
  onSave: (
    entries: ({
      performanceAccountId: number;
      ownerPersonId: number;
      year: number;
    } & ReturnType<typeof enteredBasis>)[],
  ) => void;
  isSaving: boolean;
  error: { message: string } | null;
}) {
  const currentCalendarYear = useToday().getFullYear();
  const [rows, setRows] = useState<FormRow[]>(() =>
    accounts.filter(hasEditableRothBasis).map((a) => ({
      performanceAccountId: a.performanceAccountId,
      ownerPersonId: a.ownerPersonId,
      year: a.rothBasisMeta?.year ?? currentCalendarYear,
      displayName: a.displayName,
      ownerName: a.ownerName,
      taxTypeLabel: bucketTaxTypeLabel(a.category, a.taxType),
      ...basisEntryOf(a.rothBasisMeta),
      loaded: a.rothBasisMeta && basisEntryOf(a.rothBasisMeta),
    })),
  );

  const updateRow = (key: string, field: keyof BasisEntry, value: string) => {
    setRows((prev) =>
      prev.map((r) =>
        `${r.performanceAccountId}-${r.ownerPersonId}` === key
          ? { ...r, [field]: value }
          : r,
      ),
    );
  };

  const groups = new Map<number, BulkRow[]>();
  for (const row of rows) {
    if (!groups.has(row.ownerPersonId)) groups.set(row.ownerPersonId, []);
    groups.get(row.ownerPersonId)!.push(row);
  }

  const handleSave = () => {
    onSave(
      rows.map((r) => ({
        performanceAccountId: r.performanceAccountId,
        ownerPersonId: r.ownerPersonId,
        year: r.year,
        ...enteredBasis(r.loaded, r),
      })),
    );
  };

  if (rows.length === 0) {
    return (
      <p className="text-muted text-sm">
        No Roth accounts to update yet — link a Roth IRA or 401(k)/403(b) Roth
        sub-account first.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <BulkBasisGroups groups={groups} updateRow={updateRow} />

      <div className="flex items-center gap-3 pt-2">
        <div className="flex-1" />
        <Button type="button" onClick={handleSave} disabled={isSaving}>
          {isSaving ? "Saving..." : "Save all"}
        </Button>
      </div>
      <FormError error={error} prefix="Error" />
    </div>
  );
}
