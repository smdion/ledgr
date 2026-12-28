import { describe, it, expect } from "vitest";
import {
  firstMonthReached,
  goalStatus,
  reachesTarget,
  type GoalStatusProjection,
} from "@/lib/pure/savings/goal-status";

// The household's day is Mar 10, 2027; the projection shows Mar–Aug 2027.
const today = new Date(2027, 2, 10);
const months = Array.from({ length: 6 }, (_, i) => new Date(2027, 2 + i, 1));

function goal(over: Partial<GoalStatusProjection> = {}): GoalStatusProjection {
  return {
    current: 4000,
    target: 10000,
    targetMode: "fixed",
    targetDate: "2027-07-20",
    efundNeeded: null,
    monthlyAllocation: 1000,
    balances: [5000, 6000, 7000, 8000, 9000, 10000],
    monthEvents: [null, null, null, null, null, null],
    ...over,
  };
}

const status = (over: Partial<GoalStatusProjection> = {}) =>
  goalStatus(goal(over), months, today);

describe("goalStatus: a fixed goal against its target by its date", () => {
  it("is on track when the target month's balance reaches the target", () => {
    expect(status({ targetDate: "2027-08-05" })).toEqual({
      kind: "onTrack",
      reachedMonthIndex: 5,
    });
  });

  it("is short by the target less the target month's balance when it falls short", () => {
    expect(status()).toEqual({
      kind: "short",
      amount: 1000,
      targetDate: "2027-07-20",
    });
  });

  it("never reached: short by the whole gap, with no allocation", () => {
    expect(
      status({
        monthlyAllocation: 0,
        balances: [4000, 4000, 4000, 4000, 4000, 4000],
      }),
    ).toEqual({ kind: "short", amount: 6000, targetDate: "2027-07-20" });
  });

  it("a purchase in the target month doesn't read as short", () => {
    expect(
      status({
        balances: [5000, 6000, 7000, 8000, 0, 1000],
        monthEvents: [null, null, null, null, [{ amount: -10000 }], null],
        targetDate: "2027-07-01",
      }),
    ).toEqual({ kind: "onTrack", reachedMonthIndex: 4 });
  });

  it("money drained before the target month counts as gone", () => {
    expect(
      status({
        balances: [10000, 6000, 7000, 8000, 9000, 9500],
        monthEvents: [null, [{ amount: -5000 }], null, null, null, null],
        targetDate: "2027-07-20",
      }),
    ).toEqual({ kind: "short", amount: 1000, targetDate: "2027-07-20" });
  });

  it("a balance within half a cent of the target has reached it", () => {
    expect(
      status({
        balances: [5000, 6000, 7000, 8000, 9999.996, 10000],
      }),
    ).toEqual({ kind: "onTrack", reachedMonthIndex: 4 });
  });

  it("already met is funded, whatever the date", () => {
    expect(status({ current: 10000, targetDate: null })).toEqual({
      kind: "funded",
    });
  });

  it("no target date, or a date that has come, is behind", () => {
    expect(status({ targetDate: null })).toEqual({ kind: "behind" });
    expect(status({ targetDate: "2027-03-10" })).toEqual({ kind: "behind" });
  });

  it("a date past the shown months: on track only when the last month holds the target", () => {
    expect(status({ targetDate: "2028-01-15" })).toEqual({
      kind: "onTrack",
      reachedMonthIndex: 5,
    });
    expect(
      status({
        targetDate: "2028-01-15",
        balances: [5000, 6000, 7000, 8000, 9000, 9500],
      }),
    ).toEqual({ kind: "pastView", targetDate: "2028-01-15" });
  });
});

describe("the reached-month rule the trajectory table reads", () => {
  it("counts a month's money before its own spending", () => {
    const p = goal({
      balances: [5000, 6000, 7000, 8000, 0, 1000],
      monthEvents: [null, null, null, null, [{ amount: -10000 }], null],
    });
    expect(reachesTarget(p, 4)).toBe(true);
    expect(reachesTarget(p, 5)).toBe(false);
    expect(firstMonthReached(p)).toBe(4);
    expect(firstMonthReached(goal())).toBe(5);
    expect(firstMonthReached(goal({ balances: [1, 2, 3, 4, 5, 6] }))).toBe(-1);
  });
});

describe("goalStatus: other goal shapes", () => {
  it("a balance below $0 in any month leads, with its month", () => {
    expect(status({ balances: [5000, -20, 7000, 8000, 9000, 10000] })).toEqual({
      kind: "overdrawn",
      monthIndex: 1,
    });
  });

  it("a bucket has no target to judge", () => {
    expect(status({ targetMode: "bucket" })).toEqual({ kind: "bucket" });
  });

  it("the emergency fund reads its need after repay", () => {
    expect(status({ efundNeeded: 0 })).toEqual({ kind: "efundFunded" });
    expect(status({ efundNeeded: 800 })).toEqual({
      kind: "efundBuilding",
      needed: 800,
    });
    expect(status({ efundNeeded: 800, monthlyAllocation: 0 })).toEqual({
      kind: "efundNotFunded",
      needed: 800,
    });
  });

  it("no target: planned spending that never overdraws, accumulating, or not funded", () => {
    const ongoing = { targetMode: "ongoing" as const, target: 0 };
    expect(
      status({
        ...ongoing,
        monthEvents: [null, [{ amount: -300 }], null, null, null, null],
      }),
    ).toEqual({ kind: "spendingCovered" });
    expect(status(ongoing)).toEqual({ kind: "accumulating" });
    expect(status({ ...ongoing, monthlyAllocation: 0 })).toEqual({
      kind: "notFunded",
    });
  });
});
