// "FI target spending" labels: the choice on Profiles → Retirement, and what Net Worth's FI
// card says of the spending its target covers.
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import { remedyText, type Remedy } from "./remedy";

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

/** Setting up a projection: the people and the Retirement Profile's settings (admin only). */
const SET_UP_PROJECTION: Remedy = {
  how: "Add a primary person, Retirement settings and a Retirement budget to use it.",
  what: "add a primary person, Retirement settings and a Retirement budget to use it",
};

/** The FI card's note when the Retirement budget is chosen but no projection runs. */
export const fiSpendingNoProjectionNote = (canTake: boolean) =>
  `FI target spending is the Retirement budget, but no projection can run yet, so this target covers Today's Budget. ${remedyText(SET_UP_PROJECTION, canTake)}`;
