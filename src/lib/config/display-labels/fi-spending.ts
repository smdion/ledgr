// "FI target spending" labels: the choice on Profiles → Retirement, and what Net Worth's FI
// card says of the spending its target covers.
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import type { RetirementBudgetIssue } from "./retirement-projection";

export const FI_SPENDING_LABELS: Record<FiSpendingMode, string> = {
  todays_budget: "Today's Budget",
  retirement_budget: "Retirement budget",
};

/** The choice's name, and the figure it gives on the FI card. */
export const FI_SPENDING_TITLE = "FI target spending";

/** How the FI target is worked out, true for either choice. */
export const FI_TARGET_RULE =
  "The FI target is the yearly spending it covers ÷ the FI rate.";

export const FI_SPENDING_HELP =
  "The yearly spending your FI target covers, on Net Worth and Relocation. Today's Budget: your active Budget's yearly expenses. Retirement budget: this profile's Retirement budget less everyone's Social Security. No strategy reads it.";

/** The FI card's basis line: the spending the target covers, and its dollars. */
export const FI_SPENDING_BASIS: Record<FiSpendingMode, string> = {
  todays_budget:
    "Covers Today's Budget: your active Budget's yearly expenses, in today's dollars.",
  retirement_budget:
    "Covers the Retirement budget less Social Security, in today's dollars.",
};

/** What a profile's FI target is: the rule, then what its choice covers once that is known. */
export const fiTargetText = (mode: FiSpendingMode | undefined) =>
  mode ? `${FI_TARGET_RULE} ${FI_SPENDING_BASIS[mode]}` : FI_TARGET_RULE;

/** The FI rate's help for a profile with this choice. */
export const fiRateHelp = (mode: FiSpendingMode) =>
  `${fiTargetText(mode)} Net Worth and Relocation read both from the active Retirement Profile. No withdrawal strategy reads the FI rate.`;

/** The FI card's note when the Retirement budget is chosen but no projection runs. */
export const FI_SPENDING_NO_PROJECTION_NOTE =
  "FI target spending is the Retirement budget, but no projection can run yet, so this target covers Today's Budget. Add a primary person and Retirement settings to use the Retirement budget.";

/** The FI card's note for each Retirement budget issue. */
export const FI_SPENDING_ISSUE_NOTES: Record<RetirementBudgetIssue, string> = {
  profile_gone: `The Budget Profile picked for the Retirement budget no longer exists, so this target reads today's Budget for it. Pick one on ${RETIREMENT_PROFILE_PLACE}.`,
  column_unreadable: `The Retirement budget's saved column can't be read, so this target reads the active column. Set it again on ${RETIREMENT_PROFILE_PLACE}.`,
  amount_unreadable: `The Retirement budget's saved amount can't be read, so this target reads the budget's lines. Set it again on ${RETIREMENT_PROFILE_PLACE}.`,
};
