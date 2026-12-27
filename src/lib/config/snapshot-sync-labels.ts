/** What a saved or resynced snapshot says about the budget app: what was sent and what was left out. */
import { formatCurrency } from "@/lib/utils/format";
import { formatList } from "@/lib/utils/format-list";

/** How long a message stays when it names a failure or something left out. */
const READ_ME_TOAST_MS = 15_000;

/** An owner's part that no link covers, in an account whose other part is sent. */
export type NotSentPart = { label: string; amount: number };

type SavedPush = {
  pushed: boolean;
  accountsPushed?: number;
  accountsSkipped?: number;
  error?: string;
  notSent?: readonly NotSentPart[];
};

type SavedPull = {
  pulled: number;
  error?: string;
  /** Links Ledgr took no balance from: it can't tell where the money belongs. */
  unclear?: readonly string[];
};

function notSentNote(parts: readonly NotSentPart[]): string {
  if (parts.length === 0) return "";
  const named = parts.map((p) => `${p.label} (${formatCurrency(p.amount)})`);
  return ` Not sent: ${formatList(named)}, which ${parts.length === 1 ? "isn't" : "aren't"} linked.`;
}

/** A resync's toast, for `toast.success`: it stays longer when a part was left out. */
export function snapshotResyncedToast(
  r: { posted: number; cleaned: number; notSent: readonly NotSentPart[] },
  destination = "your budget app",
): [message: string, duration: number | undefined] {
  const left = notSentNote(r.notSent);
  return [
    `Synced to ${destination} — posted ${r.posted}, cleaned ${r.cleaned}.${left}`,
    left ? READ_ME_TOAST_MS : undefined,
  ];
}

/** A failure's text as its own sentence. */
const failedNote = (what: string, error: string) =>
  ` ${what} failed: ${error.replace(/\.$/, "")}.`;

function pushedNote(push: SavedPush): string {
  if (push.error) return failedNote("Budget app push", push.error);
  const count = push.accountsPushed ?? 0;
  if (count > 0)
    return ` Pushed ${count} account${count > 1 ? "s" : ""} to your budget app.`;
  // Nothing posted and nothing skipped means no link sends anything.
  return push.accountsSkipped ? " Your budget app is already up to date." : "";
}

function unclearNote(names: readonly string[]): string {
  if (names.length === 0) return "";
  return ` Not read from your budget app: ${formatList(names)}. Ledgr can't tell where that money belongs. In Settings → Integrations, remove all links of each account named here. Then link each owner's part again, to one budget account.`;
}

/** The message after a save, or null when there is nothing to say about the budget app. */
export function snapshotSavedToast(
  push: SavedPush,
  pull: SavedPull,
): {
  message: string;
  variant: "success" | "info" | "error";
  duration: number | undefined;
} | null {
  const read = pull.error ? failedNote("Budget app read", pull.error) : "";
  const leftOut = `${unclearNote(pull.unclear ?? [])}${notSentNote(push.notSent ?? [])}`;
  const notes = `${pushedNote(push)}${read}${leftOut}`;
  if (notes === "") return null;
  const failed = Boolean(push.error ?? pull.error);
  return {
    message: `Snapshot saved.${notes}`,
    variant: failed ? "error" : leftOut ? "info" : "success",
    duration: failed || leftOut ? READ_ME_TOAST_MS : undefined,
  };
}
