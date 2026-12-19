// Setting a savings fund as the emergency fund, and making it an ordinary fund
// again: each control's label, what it says before saving, and why it is refused.
import { formatCurrency } from "@/lib/utils/format";

export const SET_EMERGENCY_FUND_LABEL = "Set as Emergency Fund";
export const MAKE_ORDINARY_FUND_LABEL = "Make this an ordinary fund";

export type EmergencyFundRefusal = "inactive" | "inside_fund" | "holds_goals";

/** Why a fund can't be the emergency fund, on its menu and from the server. */
export const EMERGENCY_FUND_REFUSALS: Record<EmergencyFundRefusal, string> = {
  inactive: "A deactivated fund can't be the emergency fund.",
  inside_fund:
    "A goal inside another fund can't be the emergency fund. Move it to the top level first.",
  holds_goals:
    "A fund with goals inside it can't be the emergency fund. Move or delete those goals first.",
};

/** Said when a save would put a goal inside the emergency fund, or it inside another fund. */
export const EMERGENCY_FUND_NESTING_REFUSAL =
  "The emergency fund can't hold goals or be inside another fund.";

/** Said when a page asks to make a fund ordinary after the mark has left it. */
export const NOT_EMERGENCY_FUND_REFUSAL =
  "This fund isn't the emergency fund any more. Reload the page.";

/** The questions the two controls ask before they save. */
export const setEmergencyFundQuestion = (name: string) =>
  `Set "${name}" as your emergency fund?`;
export const makeOrdinaryFundQuestion = (name: string) =>
  `Make "${name}" an ordinary fund?`;

/** A fund as the two controls' text reads it: `target` is its own stored one. */
export interface FundToWord {
  name: string;
  target: number | null;
  isLinked: boolean;
}

const ownTarget = ({ target }: FundToWord) =>
  target === null
    ? "with no target"
    : `with its own target of ${formatCurrency(target)}`;

const selfLoansStay = (name: string) =>
  `Self-loans and the reimbursement category stay with "${name}". Total Saved stops counting money lent from it.`;

/** What setting `fund` changes, a line each; `today` is the fund that is the
 *  emergency fund now. */
export function setEmergencyFundChanges(
  fund: FundToWord,
  today: FundToWord | null,
): string[] {
  const lines = [
    `"${fund.name}" becomes a Fixed Goal. Its target becomes months of essential expenses.`,
    "It moves from Fund Details to the Emergency Fund Detail card, without its menu. That card can make it an ordinary fund again.",
  ];
  if (today)
    lines.push(
      `"${today.name}" is your emergency fund now. It becomes an ordinary fund, ${ownTarget(today)}.`,
      selfLoansStay(today.name),
    );
  if (fund.isLinked || today?.isLinked)
    lines.push(
      "A push sets a balance target for the emergency fund and a monthly one for other funds. Change the linked category's target in your budget app first.",
    );
  return lines;
}

/** What making the emergency fund `fund` ordinary changes, a line each. */
export function makeOrdinaryFundChanges(fund: FundToWord): string[] {
  const lines = [
    `"${fund.name}" goes back to Fund Details, ${ownTarget(fund)}.`,
    'You then have no emergency fund. Its cards no longer show, and the Financial Checkup and the milestones say "Set up an emergency fund goal".',
    selfLoansStay(fund.name),
  ];
  if (fund.isLinked)
    lines.push(
      "A push then sends its monthly amount, not a balance target. Change the linked category's target in your budget app first.",
    );
  return lines;
}
