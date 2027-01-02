import { describe, expect, it } from "vitest";
import {
  budgetAnswer,
  goalsAnswer,
  independenceAnswer,
  moneyLastsAnswer,
  projectionNeeds,
  savingAnswer,
  surpriseAnswer,
  takeHomeAnswer,
  whyNoPay,
  type GoalRow,
} from "@/components/dashboard/basic/basic-answers";
import { planDuration } from "@/components/dashboard/retirement-card-stats";
import { wholeDollarMonth } from "@/lib/pure/savings/savings-capacity";

/** A partial fixture: only what the words read. */
const partly = <T>(value: object) => value as T;
type Milestone = Parameters<typeof surpriseAnswer>[0];
type Savings = Parameters<typeof savingAnswer>[0];
type Verdict = Parameters<typeof moneyLastsAnswer>[1];

// Pat takes home 4,520 a month and Sam 3,380; a 6,060 budget leaves 1,840.
const month = wholeDollarMonth([4_520, 3_380], 1_840);

describe("What is your take-home pay?", () => {
  it("names each of two earners, and neither when there is one", () => {
    expect(takeHomeAnswer({ names: ["Pat", "Sam"], month })).toMatchObject({
      light: "gray",
      answer: "$7,900 a month",
      notes: ["After tax + deductions", "Pat $4,520", "Sam $3,380"],
    });
    expect(
      takeHomeAnswer({ names: ["Pat"], month: wholeDollarMonth([4_520], 0) }),
    ).toMatchObject({
      answer: "$4,520 a month",
      notes: ["After tax + deductions"],
    });
  });

  it("no pay is a job to add until the plan pays nobody, with no year on record too", () => {
    const input = (years: object[], salary: number | null) =>
      partly<NonNullable<Parameters<typeof whyNoPay>[1]>>({
        years,
        projection: { years: [{ salary }] },
      });
    const unpaid = [{ grossIncome: null }];
    expect(whyNoPay(false, input(unpaid, null))).toBe("retired");
    expect(whyNoPay(false, input(unpaid, 80_000))).toBe("job");
    expect(whyNoPay(false, input([], null))).toBe("job");
    expect(whyNoPay(false, null)).toBe("job");
    expect(whyNoPay(true, input(unpaid, null))).toBe("salaryProfile");
  });

  it("with no pay: retired says so, anyone else is told what to add", () => {
    expect(takeHomeAnswer("retired")).toMatchObject({
      kind: "answer",
      answer: "No pay",
    });
    expect(takeHomeAnswer("job")).toMatchObject({
      kind: "needs",
      needs: "Needs a job and its pay",
      fix: { href: "/historical" },
    });
    expect(takeHomeAnswer("salaryProfile")).toMatchObject({
      kind: "needs",
      fix: { href: "/profiles?tab=salary" },
    });
  });
});

describe("Does your pay cover your budget?", () => {
  const given = { budgetMonthlyTotal: 6_060, toGoals: 1_200, spentShare: 0.92 };

  it("the amounts on screen add up", () => {
    expect(budgetAnswer({ ...given, pay: { month } })).toMatchObject({
      light: "green",
      answer: "$1,840 a month left",
      notes: [
        "Budget $6,060 a month",
        "$1,200 of what's left goes to savings goals",
        "92% spent this month",
      ],
    });
  });

  it("no budget app: nothing is said of this month's spending", () => {
    const a = budgetAnswer({ ...given, pay: { month }, spentShare: null });
    expect(JSON.stringify(a)).not.toContain("spent");
  });

  it("goals over what's left, and a month that falls short", () => {
    expect(
      budgetAnswer({ ...given, pay: { month }, toGoals: 2_000 }),
    ).toMatchObject({
      notes: expect.arrayContaining(["$2,000 a month goes to savings goals"]),
    });
    expect(
      budgetAnswer({
        ...given,
        toGoals: 0,
        pay: { month: wholeDollarMonth([5_850], -210) },
      }),
    ).toMatchObject({ light: "red", answer: "$210 a month short" });
  });

  it("no budget, no pay, neither; a retired household keeps its budget", () => {
    const none = { ...given, budgetMonthlyTotal: null };
    expect(budgetAnswer({ ...none, pay: { month } })).toMatchObject({
      needs: "Needs a budget",
    });
    expect(budgetAnswer({ ...none, pay: "job" })).toMatchObject({
      needs: "Needs your pay and a budget",
    });
    expect(budgetAnswer({ ...given, pay: "job" })).toMatchObject({
      needs: "Needs a job and its pay",
    });
    expect(budgetAnswer({ ...given, pay: "retired" })).toMatchObject({
      answer: "No pay",
      notes: ["Budget $6,060 a month", "92% spent this month"],
    });
  });
});

describe("Could you handle a surprise?", () => {
  const fund = (over: object) =>
    partly<Milestone>({
      alert: false,
      status: "reached",
      note: "6 months is fully stocked",
      value: { kind: "months", amount: 5 },
      target: { kind: "months", amount: 3 },
      ...over,
    });
  const efund = { balanceWithRepay: 22_000, essentialMonthlyExpenses: 4_400 };

  it("says the months, the money and what is next", () => {
    expect(surpriseAnswer(fund({}), efund)).toMatchObject({
      light: "green",
      answer: "5.0 months covered",
      notes: ["Emergency fund $22,000", "6 months is fully stocked"],
    });
    expect(
      surpriseAnswer(
        fund({
          status: "behind",
          note: null,
          value: { kind: "months", amount: 2 },
        }),
        efund,
      ),
    ).toMatchObject({
      light: "yellow",
      notes: ["Emergency fund $22,000", "the goal is 3 months"],
    });
  });

  it("with no goal, or no essential expenses, says what it needs", () => {
    const unknown = fund({ status: "unknown", value: null });
    expect(surpriseAnswer(unknown, null)).toMatchObject({
      needs: "Needs an emergency fund goal",
    });
    expect(
      surpriseAnswer(unknown, { ...efund, essentialMonthlyExpenses: 0 }),
    ).toMatchObject({ needs: "Needs your essential expenses" });
  });
});

describe("Are you saving enough?", () => {
  // 25,000 of own money and 4,400 of match on 140,000 of pay.
  const reading = (excludeMatch: boolean, match = 4_400) =>
    partly<Savings>({
      leads: excludeMatch ? "withoutMatch" : "withMatch",
      verdict: { kind: "matchCounted", level: "yellow", bars: [0.25, 0.15] },
      switches: { excludeMatch, includePortfolio: true },
      withMatch: {
        counted: { total: 25_000 + match, rate: (25_000 + match) / 140_000 },
      },
      withoutMatch: { counted: { total: 25_000, rate: 25_000 / 140_000 } },
    });

  it("says the rate the match switch shows, the goal and the match", () => {
    expect(savingAnswer(reading(false), "job")).toMatchObject({
      light: "yellow",
      answer: "21% of pay",
      notes: [
        "The goal is 25%",
        "employer match counted",
        "$4,400 a year of match",
      ],
    });
    expect(savingAnswer(reading(true), "job")).toMatchObject({
      answer: "18% of pay",
      notes: expect.arrayContaining(["employer match not counted"]),
    });
  });

  it("with no match, says nothing of one; with no pay, never 0%", () => {
    expect(savingAnswer(reading(false, 0), "job")).toMatchObject({
      notes: ["The goal is 25%"],
    });
    const noPay = partly<Savings>({ ...reading(false), leads: "none" });
    expect(savingAnswer(noPay, "retired")).toMatchObject({ answer: "No pay" });
    expect(savingAnswer(noPay, "job")).toMatchObject({ kind: "needs" });
  });
});

describe("Will your savings goals make it?", () => {
  const goal = (goalId: number, name: string, line: GoalRow["line"]) => ({
    goalId,
    name,
    line,
  });
  const fine = goal(1, "Car", { kind: "toGo", needed: 900, months: 4 });
  const short = goal(2, "Roof", {
    kind: "short",
    amount: 500,
    targetDate: "2028-03-15",
  });
  const overdrawn = goal(3, "Travel", {
    kind: "overdrawn",
    shortfalls: [
      { month: "Nov 2027", amount: 320, descriptions: ["Family trip"] },
    ],
  });

  it("leads with the worst and links to it", () => {
    expect(goalsAnswer([fine, overdrawn])).toMatchObject({
      light: "red",
      answer: "Travel is $320 short",
      notes: ["In Nov 2027 (Family trip)", "no other goal is short"],
      href: expect.stringContaining("3"),
    });
    expect(goalsAnswer([short, fine, overdrawn])).toMatchObject({
      answer: "Travel is $320 short",
      notes: ["In Nov 2027 (Family trip)", "1 other goal is short too"],
    });
    expect(goalsAnswer([short])).toMatchObject({
      light: "yellow",
      answer: "Roof is $500 short",
      notes: ["By Mar 2028"],
    });
  });

  it("names a goal with no contribution, and the goals when none is short", () => {
    const behind = goal(4, "Gifts", {
      kind: "needed",
      needed: 450,
      noContribution: true,
    });
    expect(goalsAnswer([behind, fine])).toMatchObject({
      answer: "Gifts needs $450",
      notes: ["No contribution", "no other goal is short"],
    });
    expect(
      goalsAnswer([
        fine,
        goal(5, "Gifts", { kind: "pastView", targetDate: "2040-01-01" }),
      ]),
    ).toMatchObject({
      light: "green",
      answer: "No goal is short",
      notes: ["Car and Gifts"],
    });
  });

  it("no goals yet", () => {
    expect(goalsAnswer([])).toMatchObject({ needs: "No savings goals yet" });
  });
});

describe("Will your money last?", () => {
  const plan = { retired: false, retirementYear: 2049, yearsToRetirement: 22 };
  const verdict = (over: object) =>
    partly<Verdict>({
      baseline: { holds: true, failure: null, endYear: 2084 },
      simulated: { absent: "notRun" },
      verdict: { kind: "waitsForSimulation" },
      ...over,
    });
  const answer = (v: Verdict, p = plan) =>
    moneyLastsAnswer(planDuration(v, 95)!, v, p);

  it("lasts, with when retirement starts or started", () => {
    expect(answer(verdict({}))).toMatchObject({
      light: "green",
      answer: "Lasts to 95+",
      notes: ["Retiring in 2049, 22 years from now"],
    });
    expect(
      answer(verdict({}), {
        retired: true,
        retirementYear: 2021,
        yearsToRetirement: 0,
      }),
    ).toMatchObject({ notes: ["Retired since 2021"] });
  });

  it("runs out: the year, in red, linked to it", () => {
    const failing = verdict({
      baseline: {
        holds: false,
        failure: { year: 2071, label: "", reason: "depleted" },
        endYear: 2084,
      },
      verdict: { kind: "needsAttention" },
    });
    expect(answer(failing)).toMatchObject({
      light: "red",
      answer: "Runs out 2071",
      href: expect.stringContaining("2071"),
    });
  });

  it("the Projection holds and the Simulation is under its bar: needs attention, with the rate", () => {
    expect(
      answer(
        verdict({
          simulated: { successRate: 0.72 },
          verdict: { kind: "needsAttention" },
        }),
      ),
    ).toMatchObject({
      light: "yellow",
      answer: "Lasts to 95+",
      notes: [expect.any(String), "Simulated success 72%"],
    });
  });

  it("not set up: what it needs, and where to set it", () => {
    expect(projectionNeeds("no_retirement_budget")).toMatchObject({
      needs: "Needs a Retirement budget",
      fix: { href: "/profiles?tab=retirement", label: "Set the amount" },
    });
    expect(projectionNeeds(null)).toMatchObject({ kind: "needs" });
  });
});

describe("How close is financial independence?", () => {
  it("says the share and the pace; covered by Social Security; or what it needs", () => {
    const fi = {
      alert: false,
      status: "onTrack",
      value: { kind: "percent", amount: 0.24 },
      short: "24% there",
      note: "On pace for 2043",
      headline: "24% of $1,395,000",
    };
    expect(independenceAnswer(partly(fi), null)).toMatchObject({
      light: "green",
      answer: "24% there",
      notes: ["On pace for 2043"],
    });
    expect(
      independenceAnswer(
        partly({ ...fi, status: "covered", value: null, headline: "Covered" }),
        null,
      ),
    ).toMatchObject({ light: "green", answer: "Covered" });
    expect(
      independenceAnswer(
        partly({ ...fi, status: "unknown", value: null }),
        "no_retirement_budget",
      ),
    ).toMatchObject({ needs: "Needs a Retirement budget" });
  });
});

it("a household with no year on record has no milestones, and is told what to add", () => {
  expect(surpriseAnswer(undefined, null)).toMatchObject({
    needs: "Needs an emergency fund goal",
  });
  expect(independenceAnswer(undefined, null)).toMatchObject({ kind: "needs" });
});
