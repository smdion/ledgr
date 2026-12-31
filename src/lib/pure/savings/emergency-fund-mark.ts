/** The emergency fund mark: which savings fund holds it, and which funds can. Imports by path: the
 *  migrator bundles this file (v0128-held-values.ts). */
import type { EmergencyFundRefusal } from "../../config/enum-values";

/** A savings fund as the mark's rules read it. */
export interface MarkableFund {
  id: number;
  priority: number;
  isActive: boolean;
  isEmergencyFund: boolean;
  parentGoalId: number | null;
}

/** The funds with the mark on at most one: the first active marked fund, by priority then id.
 *  Stored data can mark several; the others read as ordinary funds. */
export function withOneEmergencyFund<
  T extends Omit<MarkableFund, "parentGoalId">,
>(funds: readonly T[]): T[] {
  const [emergencyFund] = funds
    .filter((f) => f.isActive && f.isEmergencyFund)
    .sort((a, b) => a.priority - b.priority || a.id - b.id);
  return funds.map((f) =>
    f.isEmergencyFund && f !== emergencyFund
      ? { ...f, isEmergencyFund: false }
      : f,
  );
}

/** Why a fund can't take the mark; null when it can. A marked fund leaves the Fund Details
 *  list, and the goals inside it would go with it. */
export function emergencyFundRefusal(
  fund: MarkableFund,
  funds: readonly MarkableFund[],
): EmergencyFundRefusal | null {
  if (!fund.isActive) return "inactive";
  if (fund.parentGoalId !== null) return "inside_fund";
  if (funds.some((f) => f.parentGoalId === fund.id)) return "holds_goals";
  return null;
}

/** Whether goals can be put inside a fund: an active top-level one, not the emergency fund. */
export const canHoldGoals = (fund: Omit<MarkableFund, "id" | "priority">) =>
  fund.isActive && fund.parentGoalId === null && !fund.isEmergencyFund;
