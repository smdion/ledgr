"use client";

/**
 * Whether money is actually going in as set up — the live status next to
 * each account on the Contributions card (see lib/pure/savings/savings-pace).
 */
import type { PaceStatus } from "@/lib/pure/savings/savings-pace";
import type { LatestContribution } from "@/lib/pure/investments/deposit-check";
import {
  CONTRIBUTION_PACE_TEXT as STATUS_TEXT,
  CONTRIBUTION_PACE_TITLES as STATUS_TITLE,
} from "@/lib/config/display-labels/contribution-help";
import { formatCurrency, formatDate } from "@/lib/utils/format";

const STATUS_CLASS: Record<PaceStatus, string> = {
  met: "text-green-600 dark:text-green-400",
  on_pace: "text-green-600 dark:text-green-400",
  differs: "text-amber-600",
  no_recent: "text-amber-600",
  estimated: "text-faint",
  no_plan: "text-faint",
};

/** The hover: what the status was judged on, when there's a deposit to show. */
function titleOf(status: PaceStatus, latest?: LatestContribution | null) {
  if (!latest?.deposit) return STATUS_TITLE[status];
  return `${STATUS_TITLE[status]}.\nLatest: ${formatCurrency(latest.deposit.amount)} on ${formatDate(latest.deposit.day, "medium")} · setup: ${formatCurrency(latest.expected)} per contribution`;
}

export function PaceStatusText({
  status,
  latest,
}: {
  status: PaceStatus;
  /** The account's latest contribution vs its setup (adds the details to the hover). */
  latest?: LatestContribution | null;
}) {
  if (status === "no_plan") return null;
  return (
    <span
      className={`text-caption font-normal ${STATUS_CLASS[status]}`}
      title={titleOf(status, latest)}
    >
      {STATUS_TEXT[status]}
    </span>
  );
}
