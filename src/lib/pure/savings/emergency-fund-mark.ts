/** The emergency fund mark: which savings fund holds it. */

/** A savings fund as the mark's rules read it. */
export interface MarkableFund {
  id: number;
  priority: number;
  isActive: boolean;
  isEmergencyFund: boolean;
}

/** The funds with the mark on at most one: the first active marked fund, by priority then id.
 *  Stored data can mark several; the others read as ordinary funds. */
export function withOneEmergencyFund<T extends MarkableFund>(
  funds: readonly T[],
): T[] {
  const [emergencyFund] = funds
    .filter((f) => f.isActive && f.isEmergencyFund)
    .sort((a, b) => a.priority - b.priority || a.id - b.id);
  return funds.map((f) =>
    f.isEmergencyFund && f !== emergencyFund
      ? { ...f, isEmergencyFund: false }
      : f,
  );
}
