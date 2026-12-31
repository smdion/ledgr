import { Callout } from "./callout";

/** The notes for stored data a page leaves out or can't count (an account type
 *  this version doesn't know, a row naming a gone row, an owner not among the
 *  people, a withholding table's warning): each note names it. */
export function StoredDataNotes({
  notes,
  className = "mb-4",
}: {
  notes: string[];
  className?: string;
}) {
  return (
    notes.length > 0 && (
      <Callout tone="warn" className={className}>
        {notes.join(" ")}
      </Callout>
    )
  );
}
