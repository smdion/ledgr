/** The emergency fund mark: at most one fund reads as holding it. */
import { describe, expect, it } from "vitest";
import { withOneEmergencyFund } from "@/lib/pure/savings/emergency-fund-mark";

const fund = (
  id: number,
  over: Partial<Parameters<typeof withOneEmergencyFund>[0][number]> = {},
) => ({ id, priority: 0, isActive: true, isEmergencyFund: false, ...over });

const marked = (funds: ReturnType<typeof fund>[]) =>
  withOneEmergencyFund(funds)
    .filter((f) => f.isEmergencyFund)
    .map((f) => f.id);

describe("withOneEmergencyFund", () => {
  it("keeps the first active marked fund by priority, then id", () => {
    const on = { isEmergencyFund: true };
    expect(
      marked([
        fund(1, { ...on, priority: 5 }),
        fund(2, { ...on, priority: 1 }),
      ]),
    ).toEqual([2]);
    expect(marked([fund(9, on), fund(4, on)])).toEqual([4]);
  });

  it("passes over a deactivated marked fund, and reads none when it is the only one", () => {
    const off = fund(1, { isEmergencyFund: true, isActive: false });
    expect(marked([off, fund(2, { isEmergencyFund: true })])).toEqual([2]);
    expect(marked([off, fund(3)])).toEqual([]);
  });

  it("returns the funds in the order given, changing only the mark", () => {
    const funds = [fund(3), fund(1, { isEmergencyFund: true }), fund(2)];
    expect(withOneEmergencyFund(funds)).toEqual(funds);
  });
});
