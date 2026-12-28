import { describe, it, expect } from "vitest";
import { cardGoalLine } from "@/components/dashboard/savings-goals-card-status";
import type { GoalProjection } from "@/components/savings/types";

const today = new Date(2027, 2, 10);
const months = [0, 1, 2].map((i) => new Date(2027, 2 + i, 1));

function goal(over: Partial<GoalProjection> = {}): GoalProjection {
  return {
    name: "Fund",
    goalId: 1,
    current: 1000,
    target: 0,
    targetMode: "ongoing",
    targetDate: null,
    efundNeeded: null,
    monthlyAllocation: 100,
    monthlyAllocations: [100, 100, 100],
    balances: [1100, 1200, 1300],
    monthEvents: [null, null, null],
    hasOverride: [false, false, false],
    ...over,
  };
}

describe("cardGoalLine: the Dashboard card's line from the goal's status", () => {
  it("a goal with no fixed target shows its planned spending, or nothing", () => {
    expect(cardGoalLine(goal(), months, today, 300)).toEqual({
      kind: "planned",
      totalPlanned: 300,
    });
    // A transfer out is no planned spending: nothing to show.
    expect(cardGoalLine(goal(), months, today, 0)).toEqual({ kind: "none" });
  });

  it("a balance below $0 lists the months with planned spending", () => {
    const line = cardGoalLine(
      goal({
        balances: [1100, -200, -100],
        monthEvents: [
          null,
          [
            {
              id: "1:2027-04",
              plannedTxId: 1,
              occurrenceMonth: "2027-04",
              amount: -1400,
              description: "Roof",
            },
          ],
          null,
        ],
      }),
      months,
      today,
      1400,
    );
    expect(line).toEqual({
      kind: "overdrawn",
      shortfalls: [{ month: "Apr 2027", amount: 200, descriptions: ["Roof"] }],
    });
  });

  it("below $0 with no planned spending that month: the amount needed", () => {
    expect(
      cardGoalLine(goal({ balances: [-50, 50, 150] }), months, today, 0),
    ).toEqual({ kind: "needed", needed: 50, noContribution: false });
  });

  it("the emergency fund still short: its need after repay", () => {
    expect(
      cardGoalLine(
        goal({ efundNeeded: 2500, monthlyAllocation: 0 }),
        months,
        today,
        0,
      ),
    ).toEqual({ kind: "needed", needed: 2500, noContribution: true });
  });

  it("a fixed goal: behind with no date, funded, or on track with its months to go", () => {
    const fixed = { targetMode: "fixed" as const, target: 1300 };
    expect(cardGoalLine(goal(fixed), months, today, 0)).toEqual({
      kind: "needed",
      needed: 300,
      noContribution: false,
    });
    expect(
      cardGoalLine(goal({ ...fixed, current: 1300 }), months, today, 0),
    ).toEqual({ kind: "funded" });
    expect(
      cardGoalLine(
        goal({ ...fixed, targetDate: "2027-05-20" }),
        months,
        today,
        0,
      ),
    ).toEqual({ kind: "toGo", needed: 300, months: 3 });
  });
});
