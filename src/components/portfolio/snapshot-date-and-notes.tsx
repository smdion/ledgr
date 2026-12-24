/** The day a new snapshot is saved under, and its note. */
import { FormField, FormInput } from "@/components/forms";

export function SnapshotDateAndNotes({
  date,
  onDate,
  notes,
  onNotes,
}: {
  date: string;
  onDate: (date: string) => void;
  notes: string;
  onNotes: (notes: string) => void;
}) {
  return (
    <div className="flex items-end gap-4">
      <FormField label="Snapshot Date">
        <FormInput
          type="date"
          value={date}
          onChange={(e) => onDate(e.target.value)}
        />
      </FormField>
      <FormField label="Notes (optional)" className="flex-1">
        <FormInput
          value={notes}
          onChange={(e) => onNotes(e.target.value)}
          placeholder="e.g. Monthly snapshot"
        />
      </FormField>
    </div>
  );
}
