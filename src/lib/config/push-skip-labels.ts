// Why a push to the budget app left an item out, and its wording in the push
// preview and the toast; and how a linked item's unknown budget app value reads.
// Components import from here — never define local label maps.
import {
  BUDGET_SERVICES,
  type BudgetApiService,
  type GoalShape,
} from "./budget-apps";
import {
  AMOUNT_UNKNOWN_STATUSES,
  NO_PAY_THIS_YEAR,
} from "./contribution-resolution-labels";

/** Why a push sends no amount for an item (never $0 in its place), in the order
 *  the notes list them: its saved amount isn't a number, it has none for the
 *  column, or its linked amount is unknown (AMOUNT_UNKNOWN_STATUSES; FALLBACKS). */
export const PUSH_SKIP_REASONS = [
  "unreadable",
  "missing",
  ...AMOUNT_UNKNOWN_STATUSES,
] as const;
export type PushSkipReason = (typeof PUSH_SKIP_REASONS)[number];

/** Each reason's wording. */
export const PUSH_SKIP_WHY: Record<PushSkipReason, string> = {
  unreadable: "saved amount isn't a number",
  missing: "no saved amount for this column",
  unreadable_in_profile:
    "the Contribution Profile in use saves an amount this version can't read",
  no_pay_period: `its contribution account has ${NO_PAY_THIS_YEAR}`,
};

/** The step that lets a push write a target of each kind, per budget app. */
const OTHER_TARGET_STEP: Record<BudgetApiService, Record<GoalShape, string>> = {
  ynab: {
    monthly: "change or remove it there first",
    "target-balance": "set one there first",
  },
  actual: {
    monthly: "remove the #template line from its note first",
    "target-balance": "remove the #template line from its note first",
  },
};

/** Why a push left a category alone: its target isn't of the kind (`shape`)
 *  the push writes. The client's refusal and the toast both say this. */
export function otherTargetWhy(
  service: BudgetApiService,
  shape: GoalShape,
): string {
  const app = BUDGET_SERVICES[service].label;
  const fact =
    shape === "monthly"
      ? `its target in ${app} isn't a plain monthly one`
      : `its category in ${app} has no balance target`;
  return `${fact} (${OTHER_TARGET_STEP[service][shape]})`;
}

/** How a linked item's budget app value reads when the app's last sync doesn't list its
 *  category, or the list couldn't be read. */
export const SYNC_UNKNOWN_LABEL = {
  notListed: "not in last sync",
  notRead: "couldn't read",
} as const;
