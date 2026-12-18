/** The emergency fund mark: at most one fund reads as holding it. */
import { describe, expect, it } from "vitest";
import {
  canHoldGoals,
  emergencyFundRefusal,
  withOneEmergencyFund,
  type MarkableFund,
} from "@/lib/pure/savings/emergency-fund-mark";
import { setEmergencyFundChanges } from "@/lib/config/display-labels/emergency-fund-mark";

const fund = (id: number, over: Partial<MarkableFund> = {}): MarkableFund => ({
  id,
  priority: 0,
  isActive: true,
  isEmergencyFund: false,
  parentGoalId: null,
  ...over,
});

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

describe("emergencyFundRefusal", () => {
  it("takes only an active top-level fund with no goals inside it", () => {
    const home = fund(1);
    const roof = fund(2, { parentGoalId: 1 });
    const off = fund(3, { isActive: false });
    const plain = fund(4);
    const funds = [home, roof, off, plain];
    expect(funds.map((f) => emergencyFundRefusal(f, funds))).toEqual([
      "holds_goals",
      "inside_fund",
      "inactive",
      null,
    ]);
  });
});

describe("canHoldGoals", () => {
  it("leaves out the emergency fund, a deactivated fund and a goal inside a fund", () => {
    expect(
      [
        fund(1),
        fund(2, { isEmergencyFund: true }),
        fund(3, { isActive: false }),
        fund(4, { parentGoalId: 1 }),
      ].map(canHoldGoals),
    ).toEqual([true, false, false, false]);
  });
});

describe("setEmergencyFundChanges", () => {
  it("says what the fund that has the mark now becomes, only when there is one", () => {
    const fundB = { name: "Rainy Day", isLinked: false };
    expect(setEmergencyFundChanges(fundB, null)).toHaveLength(2);
    const today = { name: "Reserve", target: null, isLinked: false };
    const changes = setEmergencyFundChanges(fundB, today);
    expect(changes).toHaveLength(4);
    expect(changes[2]).toBe(
      '"Reserve" is your emergency fund now. It becomes an ordinary fund, with no target.',
    );
  });

  it("names the budget app step when either fund is linked", () => {
    const linked = { name: "Reserve", target: 12_000, isLinked: true };
    expect(
      setEmergencyFundChanges({ name: "Rainy Day", isLinked: false }, linked),
    ).toHaveLength(5);
  });
});
