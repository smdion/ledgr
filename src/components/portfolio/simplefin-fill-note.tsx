import type { RouterOutputs } from "@/lib/trpc";
import { formatCurrency, formatDate } from "@/lib/utils/format";

type Suggestions = RouterOutputs["investments"]["listSnapshotSuggestions"];

/** Where an account's filled balance came from, and how one feed balance was divided across its parts. */
export function SimplefinFillNote({
  note,
  snapshotTooOld,
}: {
  note: NonNullable<Suggestions>["accounts"][number];
  snapshotTooOld: boolean | undefined;
}) {
  const asOf = note.balanceDate
    ? ` as of ${formatDate(note.balanceDate, "medium")}`
    : "";
  return (
    <p
      className={`text-caption py-1 pl-6 ${note.split ? "text-amber-700 dark:text-amber-400" : "text-faint"}`}
    >
      {note.split
        ? `SimpleFIN reports one balance for this account (${formatCurrency(note.total)}${asOf}), so it's divided across these parts: ${
            note.newMoney
              ? `${formatCurrency(note.newMoney)} of new contributions placed by your paycheck setup${note.newMoneyEstimated ? " (estimated — this account sends only a balance)" : ""}, then `
              : ""
          }the rest divided by each part's size${snapshotTooOld ? " (your last snapshot is too old to place new contributions from the paycheck setup)" : ""}. Check against your statement.`
        : `From SimpleFIN${asOf}.`}
    </p>
  );
}
