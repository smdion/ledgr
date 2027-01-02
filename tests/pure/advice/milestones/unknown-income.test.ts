/**
 * A year whose gross income isn't known, as the milestones judge it: needing
 * income, or leaving that part out, never as a year with no pay. Made-up
 * figures only.
 */
import { describe, expect, it } from "vitest";
import {
  evaluateMilestones,
  type MilestoneInput,
  type MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones";
import { sinceLastYear } from "@/lib/pure/advice/milestones/milestone-summaries";
import { owedHomeResult } from "@/lib/pure/advice/milestones/paid-off-home";
import {
  makeInput,
  makeProjection,
  makeYear,
  PRICES,
} from "../../../fixtures/milestones";

const unknown = { grossIncome: null, wealthScore: null };
const now = makeYear(unknown);
const before = makeInput().years.slice(0, 2);
const judge = (overrides: Partial<MilestoneInput> = {}) => {
  const results = evaluateMilestones(
    makeInput({ years: [...before, now], ...overrides }),
  );
  return (id: MilestoneResult["id"]) => results.find((r) => r.id === id)!;
};

describe("this year's income isn't known", () => {
  it("the wealth formula, the checkpoints and housing need income", () => {
    const of = judge();
    for (const id of ["wealthFormula", "moneyGuyCheckpoints"] as const)
      expect(of(id)).toMatchObject({
        status: "unknown",
        headline: "Needs income and birth dates",
      });
    expect(of("housing")).toMatchObject({
      status: "unknown",
      headline: "Needs income",
    });
  });

  it("growth against pay isn't judged", () => {
    expect(judge()("moneyWorksHarder")).toMatchObject({
      status: "unknown",
      target: null,
    });
    // Retired: a past year's growth against its pay is no progress toward this year's.
    const past = makeYear({
      year: 2025,
      isCurrent: false,
      gain: 60_000,
      grossIncome: 100_000,
    });
    const projection = {
      years: makeProjection(2026, 300_000, 0.05, 66),
      prices: PRICES,
    };
    expect(
      judge({ years: [past, now], projection })("moneyWorksHarder"),
    ).toMatchObject({
      status: "unknown",
      headline: "2025: $60,000 growth vs $100,000 pay",
      progress: null,
      note: null,
    });
  });

  it("the car rule's payment share needs income", () => {
    const car = {
      name: "Car",
      purchasePrice: 30_000,
      originalAmount: 24_000,
      termMonths: 36,
      monthlyPayment: 600,
    };
    const borrowing = {
      carLoans: [car],
      studentLoans: [],
      jointStudentLoans: 0,
    };
    expect(judge({ borrowing })("carRule")).toMatchObject({
      status: "unknown",
      headline: "Needs income",
    });
  });

  it("the wealth score keeps its own average of the pay on record, with no job today", () => {
    const betweenJobs = makeYear({ grossIncome: null, wealthScore: 1.2 });
    expect(
      judge({ years: [...before, betweenJobs] })("wealthFormula").value,
    ).toEqual({ kind: "multiple", amount: 1.2 });
  });

  it("extra principal is neither asked for nor called too much", () => {
    const mortgage = {
      active: true,
      monthlyHousingCost: 2_500,
      payoffYear: 2056,
      balance: 350_000,
      annualRate: 0.06,
      principalAndInterest: 2_100,
    };
    const owed = (year: typeof now) =>
      owedHomeResult(makeInput({ mortgage }), year, null);
    expect(owed(makeYear()).nextStep ?? owed(makeYear()).note).toMatch(
      /more principal a month/,
    );
    expect(owed(now)).toMatchObject({
      status: "behind",
      nextStep: null,
      note: null,
    });
  });

  it("since last year leaves out the lines that need it, and keeps net worth", () => {
    expect(sinceLastYear([...before, now])).toEqual({
      fromYear: 2025,
      netWorth: [320_000, 400_000],
      liquidMultiple: null,
      wealthScore: null,
    });
  });
});

describe("a past year's income isn't known", () => {
  it("that year reaches no checkpoint, score or growth mark", () => {
    const rich = { liquid: 3_000_000, retirement: 2_500_000, gain: 400_000 };
    const years = [
      makeYear({ ...before[0], ...rich, ...unknown }),
      makeYear({ ...before[1], gain: 1_000 }),
      makeYear(),
    ];
    const of = judge({ years });
    expect(of("moneyWorksHarder").reachedYear).toBeNull();
    expect(of("wealthFormula").reachedYear).toBeNull();
    const reached = of("moneyGuyCheckpoints").achievements.map((a) => a.year);
    expect(reached).not.toContain(2024);
  });
});

it("a score that isn't known through the 3-year average needs income too", () => {
  const year = makeYear({ wealthScore: null });
  expect(judge({ years: [...before, year] })("wealthFormula").status).toBe(
    "unknown",
  );
});
