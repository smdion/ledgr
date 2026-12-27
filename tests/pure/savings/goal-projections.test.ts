/** goalStandingsOf: what each goal's projection says of it, on invented goals worked by hand. */
import { describe, it, expect } from "vitest";
import {
  goalProjectionsOf,
  goalStandingsOf,
  poolByYearOf,
} from "@/lib/pure/savings/goal-projections";

type Summary = Parameters<typeof goalStandingsOf>[0];

const today = new Date(2027, 9, 10);

const row = (id: number, over: Partial<Summary["goals"][number]> = {}) => ({
  id,
  parentGoalId: null,
  targetMode: "fixed",
  targetDate: null,
  isEmergencyFund: false,
  currentMonthBudgeted: null,
  ...over,
});

/** One goal: 1,000 saved of 5,000, at 300 a month. */
const summaryOf = (over: Partial<Summary> = {}): Summary => ({
  savings: {
    goals: [
      {
        goalId: 1,
        name: "Example Trip",
        current: 1_000,
        target: 5_000,
        monthlyAllocation: 300,
        progress: 0.2,
      },
    ],
  },
  goals: [row(1)],
  plannedTransactions: [],
  allocationOverrides: [],
  efund: null,
  ...over,
});

const standing = (
  over: Partial<Summary> = {},
  pool = new Map<number, number>(),
  chosenYears = 3,
) => goalStandingsOf(summaryOf(over), pool, today, chosenYears)[0]!;

const planned = (transactionDate: string, amount: number) => [
  {
    id: 9,
    goalId: 1,
    transactionDate,
    description: "Deposit due",
    amount,
    isRecurring: false,
    recurrenceMonths: null,
  },
];

describe("goalStandingsOf: months to target", () => {
  it("counts whole months at the monthly amount: 4,000 left at 300 is 14", () => {
    expect(standing().monthsToTarget).toBe(14);
  });

  it("counts planned spending: 1,200 spent on the way is 4 months more", () => {
    // 5,200 at 300 = 17.3, so 18.
    const spent = { plannedTransactions: planned("2027-12-05", -1_200) };
    expect(standing(spent).monthsToTarget).toBe(18);
  });

  it("counts a pay raise: 300 doubles from January", () => {
    // Oct–Dec add 900; the other 3,100 at 600 take 5.2, so 6: 9 in all.
    const pool = new Map([
      [2027, 1_000],
      [2028, 2_000],
    ]);
    expect(standing({}, pool).monthsToTarget).toBe(9);
  });

  it("looks past the chosen years, and is null when no month reaches it", () => {
    expect(standing({}, undefined, 1).monthsToTarget).toBe(14);
    const { goals } = summaryOf().savings;
    const unfunded = { goals: [{ ...goals[0]!, monthlyAllocation: 0 }] };
    expect(standing({ savings: unfunded }).monthsToTarget).toBeNull();
  });

  it("is 0 once met, and null for a goal with no fixed target", () => {
    const { goals } = summaryOf().savings;
    const met = { goals: [{ ...goals[0]!, current: 5_000 }] };
    expect(standing({ savings: met }).monthsToTarget).toBe(0);
    const ongoing = { goals: [row(1, { targetMode: "ongoing" })] };
    expect(standing(ongoing).monthsToTarget).toBeNull();
  });

  it("reads the emergency fund's target whatever its mode", () => {
    const fund = {
      goals: [row(1, { targetMode: "ongoing", isEmergencyFund: true })],
      efund: { neededAfterRepay: 4_000 },
    };
    expect(standing(fund)).toMatchObject({
      monthsToTarget: 14,
      status: { kind: "efundBuilding", needed: 4_000 },
    });
  });
});

describe("goalStandingsOf: status over the chosen years", () => {
  it("judges only the chosen years, as the pages do", () => {
    const later = { goals: [row(1, { targetDate: "2028-11-20" })] };
    expect(standing(later, undefined, 1).status).toEqual({
      kind: "pastView",
      targetDate: "2028-11-20",
    });
    expect(standing(later, undefined, 3).status).toEqual({
      kind: "onTrack",
      reachedMonthIndex: 13,
    });
  });

  it("gives a sub-goal's standing too, which the pages' list leaves out", () => {
    const { goals } = summaryOf().savings;
    const both = summaryOf({
      savings: { goals: [goals[0]!, { ...goals[0]!, goalId: 2 }] },
      goals: [row(1), row(2, { parentGoalId: 1 })],
    });
    const none = new Map<number, number>();
    expect(goalStandingsOf(both, none, today, 3).map((g) => g.goalId)).toEqual([
      1, 2,
    ]);
    expect(
      goalProjectionsOf(both, none, today, 36).map((g) => g.goalId),
    ).toEqual([1]);
  });
});

describe("poolByYearOf", () => {
  it("leaves out a person with no paycheck, and is empty with no pay", () => {
    const people = [
      {
        paycheck: { netPay: 2_000, periodsPerYear: 24 },
        job: {
          extraPaycheckRouting: {
            yearlyGrowth: { "2028": { type: "pct" as const, value: 10 } },
          },
        },
      },
      { paycheck: null, job: null },
    ];
    const years = { startYear: 2027, projectionYears: 1 };
    // 2028: 2,200 twice a month less a 3,000 budget.
    expect(poolByYearOf({ people }, 1_000, 3_000, years)).toEqual(
      new Map([
        [2027, 1_000],
        [2028, 1_400],
      ]),
    );
    expect(poolByYearOf(undefined, 1_000, 3_000, years).size).toBe(0);
  });
});
