// Why a budget amount wasn't saved, apart from the display-labels index so the other pages
// don't bundle it.
import { NO_PAY_SCHEDULE } from "../contribution-resolution-labels";
import { CONTRIBUTION_PROFILE_PLACE } from "../profile-tabs";

/** Why a linked contribution's amount can't be set from its budget line. */
export type LinkedEditRefusal =
  "deleted" | "no-pay-schedule" | "percent-of-pay" | "unreadable-entry";

export type SkippedAmountReason = LinkedEditRefusal | "column-out-of-range";

const BUDGET_CHANGED =
  "This budget changed since you started editing. Reload to see it as it is now.";

export const SKIPPED_AMOUNT_REASONS: Record<SkippedAmountReason, string> = {
  deleted: BUDGET_CHANGED,
  "column-out-of-range": BUDGET_CHANGED,
  "no-pay-schedule": `A linked contribution ${NO_PAY_SCHEDULE.why}. ${NO_PAY_SCHEDULE.fix}`,
  "percent-of-pay": `A linked contribution is set as a percent of pay. Change the percent, or set a dollar amount, on ${CONTRIBUTION_PROFILE_PLACE}.`,
  "unreadable-entry": `This version of Ledgr can't read all of a linked contribution's saved settings, so it can't change the amount. Update Ledgr, or set it again on ${CONTRIBUTION_PROFILE_PLACE}.`,
};

/** What a save of several amounts says when it skipped some: how many, and each reason once. */
export function skippedAmountsText(
  skipped: readonly { reason: SkippedAmountReason }[],
  saved: number,
): string {
  const why = new Set(skipped.map((s) => SKIPPED_AMOUNT_REASONS[s.reason]));
  return [
    `${skipped.length} of ${saved + skipped.length} amounts couldn't be saved.`,
    ...why,
  ].join(" ");
}
