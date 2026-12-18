/** The success/failure toast text for a push to or pull from an external budget API. */
import {
  PUSH_SKIP_REASONS,
  PUSH_SKIP_WHY,
  otherTargetWhy,
  type PushSkipReason,
} from "@/lib/config/push-skip-labels";
import {
  GOAL_SHAPES,
  type BudgetApiService,
  type GoalShape,
} from "@/lib/config/budget-apps";
import { staleSyncLinkNote, type CanTake } from "@/lib/config/display-labels";

/** Success-toast wording for a push/pull to an external budget API, shared so
 *  every sync toast reads the same. */
export function formatSyncResultToast(
  count: number,
  action: "push" | "pull",
  destination: string,
  /** Items the provider can't take (BudgetApiError "unsupported"/"conflict"),
   *  so a push that couldn't land never reads as "already up to date". */
  skippedUnsupported = 0,
  /** Requests that failed (network/auth/rate-limit/bad shape), so a failure
   *  never reads as "already up to date". */
  failed = 0,
  failureMessage?: string,
  /** An Actual goal push only writes a `#template` note line, live once the
   *  household runs "Apply Budget Template"; the toast says so. Set only for
   *  Actual goal pushes (YNAB writes a real goal field). */
  requiresManualApply = false,
): string {
  if (failed > 0 && count === 0) {
    const detail = failureMessage ? ` (${failureMessage})` : "";
    return `${action === "push" ? "Push" : "Pull"} failed for ${failed} item${failed !== 1 ? "s" : ""}${detail} — nothing was sent to ${destination}.`;
  }
  if (skippedUnsupported > 0 && count === 0) {
    return `Couldn't ${action === "push" ? "set" : "read"} goal amounts in ${destination} for ${skippedUnsupported} item${skippedUnsupported !== 1 ? "s" : ""} — check ${skippedUnsupported !== 1 ? "these goals" : "this goal"} in ${destination}.`;
  }
  if (count === 0) {
    return `No changes to ${action} — already up to date`;
  }
  const verb = action === "push" ? "Pushed" : "Pulled";
  const preposition = action === "push" ? "to" : "from";
  const base = `${verb} ${count} item${count !== 1 ? "s" : ""} ${preposition} ${destination}`;
  const notes = [
    skippedUnsupported > 0 ? `${skippedUnsupported} skipped` : null,
    failed > 0 ? `${failed} failed` : null,
  ].filter((n): n is string => n != null);
  const withNotes =
    notes.length > 0
      ? `${base} (${notes.join(", ")} — check ${destination})`
      : base;
  return requiresManualApply
    ? `${withNotes} as a goal template — open ${destination} and run "Apply Budget Template" to assign it to a month's budget.`
    : withNotes;
}

/** A push toast naming the items it left out, per reason with any. */
function withNotPushed(
  message: string,
  reasons: readonly { why: string; named: readonly string[] }[],
): string {
  return reasons
    .filter(({ named }) => named.length > 0)
    .reduce(
      (text, { why, named }) =>
        `${text.replace(/\.$/, "")} — not pushed, ${why}: ${named.join(", ")}`,
      message,
    );
}

/** A push toast naming the items it left out, per PushSkipReason (never sent
 *  as $0), each reason in its PUSH_SKIP_WHY wording. */
export function withUnreadableItems(
  message: string,
  skipped: Partial<Record<PushSkipReason, readonly string[]>>,
): string {
  return withNotPushed(
    message,
    PUSH_SKIP_REASONS.map((reason) => ({
      why: PUSH_SKIP_WHY[reason],
      named: skipped[reason] ?? [],
    })),
  );
}

/** A push toast naming the funds whose category keeps another kind of target
 *  than the one (`shape`) the push writes. */
export function withKeptTargets(
  message: string,
  kept: readonly { name: string; shape: GoalShape }[],
  service: BudgetApiService,
): string {
  return withNotPushed(
    message,
    GOAL_SHAPES.map((shape) => ({
      why: otherTargetWhy(service, shape),
      named: kept.filter((k) => k.shape === shape).map((k) => k.name),
    })),
  );
}

/** A push or pull toast that says the sync wrote the active profile because
 *  its link names a deleted one (`staleLink`). */
export function withStaleLink(
  message: string,
  staleLink: boolean,
  canTake: CanTake,
): string {
  return staleLink ? `${message} — ${staleSyncLinkNote(canTake)}` : message;
}

/** A pull toast with the items it left out because their saved amounts have
 *  no linked column, named after it (never written into another column). */
export function withUnwritableItems(
  message: string,
  names: readonly string[] = [],
): string {
  if (names.length === 0) return message;
  return `${message} — not pulled, saved amounts have no linked column: ${names.join(", ")}`;
}
