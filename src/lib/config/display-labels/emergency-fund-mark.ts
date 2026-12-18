// Setting a savings fund as the emergency fund: the control's label, what it says
// before saving, and why a fund can't be set.
import { formatCurrency } from "@/lib/utils/format";

export const SET_EMERGENCY_FUND_LABEL = "Set as Emergency Fund";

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

/** The question the control asks before it saves. */
export const setEmergencyFundQuestion = (name: string) =>
  `Set "${name}" as your emergency fund?`;

/** What setting `fund` changes, a line each; `today` is the fund that is the
 *  emergency fund now. */
export function setEmergencyFundChanges(
  fund: { name: string; isLinked: boolean },
  today: { name: string; target: number | null; isLinked: boolean } | null,
): string[] {
  const lines = [
    `"${fund.name}" becomes a Fixed Goal. Its target becomes months of essential expenses.`,
    "It moves from Fund Details to the Emergency Fund Detail card, without its menu. To change it back, set another fund.",
  ];
  if (today)
    lines.push(
      `"${today.name}" is your emergency fund now. It becomes an ordinary fund, ${
        today.target === null
          ? "with no target"
          : `with its own target of ${formatCurrency(today.target)}`
      }.`,
      `Self-loans and the reimbursement category stay with "${today.name}". Total Saved stops counting money lent from it.`,
    );
  if (fund.isLinked || today?.isLinked)
    lines.push(
      "A push sets a balance target for the emergency fund and a monthly one for other funds. Change the linked category's target in your budget app first.",
    );
  return lines;
}
