/** A budget/savings match row's status badge, and why a stored link isn't shown. */
import React from "react";
import type { MatchStatus } from "@/lib/pure/sync/budget-preview";
import { STATUS_STYLES } from "./integrations-types";

export function StatusBadge({ status }: { status: MatchStatus }) {
  const s = STATUS_STYLES[status];
  return (
    <span
      className={`text-caption rounded px-1.5 py-0.5 whitespace-nowrap ${s.bg} ${s.text}`}
    >
      {s.label}
    </span>
  );
}

/** Before the picker on a row whose stored link isn't shown: the category and why. */
export function StoredLinkNote({
  status,
  name,
  categoryId,
}: {
  status: MatchStatus;
  name: string | null;
  categoryId: string | null;
}) {
  if (!name) return null;
  if (status === "hidden")
    return (
      <span
        className="text-caption text-muted mr-1 italic"
        title={`Linked to "${name}", which is hidden in your budget app. Unhide it there, or choose another.`}
      >
        &ldquo;{name}&rdquo; is hidden —
      </span>
    );
  if (status === "orphaned")
    return (
      <span
        className="text-caption mr-1 text-red-600 italic"
        title={`Was linked to "${name}" (id ${categoryId}), which no longer exists in the connected budget`}
      >
        was &ldquo;{name}&rdquo; —
      </span>
    );
  return null;
}
