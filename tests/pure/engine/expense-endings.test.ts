import { describe, expect, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import {
  growingBudget,
  loanPaymentsDue,
} from "@/lib/pure/engine/expense-endings";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { acct, household } from "../fixtures/two-person-household";

const returnRates = Array.from({ length: 70 }, (_, i) => ({
  label: `Age ${30 + i}`,
  rate: 0.05,
}));
const base = (
  overrides: Partial<ProjectionInput> = {},
  decumulation: Partial<ProjectionInput["decumulationDefaults"]> = {},
) =>
  household(
    [acct("Ann IRA", "ira", 2000000, 1)],
    {
      asOfDate: new Date("2026-01-01"),
      currentAge: 50,
      birthYear: 1976,
      perPersonBirthYears: [1976],
      // One person, Ann, born 1976: none of the default couple's entries.
      socialSecurityEntries: undefined,
      withdrawalsStartYear: 2036,
      projectionEndYear: 2050,
      currentSalary: 150000,
      salaryGrowthRate: 0,
      annualExpenses: 100000,
      decumulationAnnualExpenses: 100000,
      inflationRate: 0,
      returnRates,
      ...overrides,
    },
    decumulation,
  );
const row = (i: ProjectionInput, y: number) =>
  calculateProjection(i).projectionByYear.find((r) => r.year === y)!;
const spend = (i: ProjectionInput, y: number) => row(i, y).projectedExpenses;

describe("the budget's two parts", () => {
  const endings = [
    { year: 2030, accumulation: 20000, decumulation: 25000 },
    { year: 2032, accumulation: 30000, decumulation: 0 },
  ];
  it("what grows leaves out every payment, paid off or not", () => {
    expect(growingBudget(100000, endings, "accumulation")).toBe(50000);
    expect(growingBudget(100000, endings, "decumulation")).toBe(75000);
    expect(growingBudget(100000, undefined, "decumulation")).toBe(100000);
  });
  it("each payment is due until its own year", () => {
    const due = (year: number) =>
      loanPaymentsDue(endings, "accumulation", year);
    expect(due(2029)).toBe(50000);
    expect(due(2030)).toBe(30000);
    expect(due(2032)).toBe(0);
    expect(loanPaymentsDue(endings, "decumulation", 2029)).toBe(25000);
    expect(loanPaymentsDue(undefined, "accumulation", 2029)).toBe(0);
  });
});

describe("a loan payment stays flat until payoff (3% inflation)", () => {
  // $85,000 a year, $24,000 of it the payment, retired in 2026 and paid off in December 2037.
  const loan = [{ year: 2038, accumulation: 24000, decumulation: 24000 }];
  const retired = (
    overrides: Partial<ProjectionInput> = {},
    decumulation: Partial<ProjectionInput["decumulationDefaults"]> = {},
  ) =>
    base(
      {
        withdrawalsStartYear: 2026,
        annualExpenses: 85000,
        decumulationAnnualExpenses: 85000,
        inflationRate: 0.03,
        expenseEndings: loan,
        ...overrides,
      },
      decumulation,
    );

  it("61,000 grows beside a flat 24,000, then the 61,000 goes on alone", () => {
    const i = retired();
    expect(spend(i, 2026)).toBe(85000);
    // 61,000 × 1.03^11 + 24,000; 61,000 × 1.03^12.
    expect(spend(i, 2037)).toBeCloseTo(108438.27, 1);
    expect(spend(i, 2038)).toBeCloseTo(86971.41, 1);
  });

  it("over the 12 years it charges $52,608 less than a payment that grew", () => {
    const years = Array.from({ length: 12 }, (_, k) => 2026 + k);
    const total = (i: ProjectionInput) =>
      years.reduce((sum, y) => sum + spend(i, y), 0);
    // The sum of 24,000 × (1.03^k − 1), k = 0 to 11.
    const grown = total(retired({ expenseEndings: undefined }));
    expect(grown - total(retired())).toBeCloseTo(52608.71, 0);
  });

  it("working years hold it flat too, and retirement starts from the same payment", () => {
    // Retires in 2033: 61,000 × 1.03^6 + 24,000, then 61,000 × 1.03^7 + 24,000.
    const i = retired({ withdrawalsStartYear: 2033 });
    expect(spend(i, 2032)).toBeCloseTo(96837.19, 1);
    expect(spend(i, 2033)).toBeCloseTo(99022.31, 1);
  });

  it("the budget line reads the same as Fixed's spending", () => {
    const y = row(retired(), 2037);
    expect(y.phase === "decumulation" && y.budgetOnlyExpenses).toBe(
      y.projectedExpenses,
    );
  });

  it("a Simulation trial's inflation moves only the rest", () => {
    // Year 1's prices rise 3% + 7%: 61,000 × 1.10 + 24,000.
    const i = retired({ inflationShocks: [0, 0.07] });
    expect(spend(i, 2027)).toBeCloseTo(91100, 1);
  });

  it("a year sized from the balance pays it out of that amount", () => {
    const share = (expenseEndings: ProjectionInput["expenseEndings"]) =>
      spend(
        retired(
          { expenseEndings },
          { withdrawalStrategy: "constant_percentage" },
        ),
        2030,
      );
    expect(share(loan)).toBe(share(undefined));
  });

  it("Guardrails: a payoff in a calm market sets off no raise", () => {
    // Returns equal inflation, so the balance alone moves the rate; the loan ends after a year.
    const i = retired(
      {
        expenseEndings: [
          { year: 2027, accumulation: 24000, decumulation: 24000 },
        ],
      },
      { withdrawalStrategy: "guyton_klinger" },
    );
    expect(spend(i, 2027)).toBeCloseTo(61000 * 1.03, 1);
  });
});

describe("a loan paid off in the projection", () => {
  const ending = { year: 2030, accumulation: 20000, decumulation: 20000 };

  it("before retirement: spending drops, and stays dropped in retirement", () => {
    const i = base({ expenseEndings: [ending] });
    expect(spend(i, 2029)).toBeCloseTo(100000, 0);
    expect(spend(i, 2030)).toBeCloseTo(80000, 0);
    expect(spend(i, 2040)).toBeCloseTo(80000, 0);
  });

  it("before retirement, with a separate retirement budget: taken at its seed", () => {
    const i = base({
      decumulationAnnualExpenses: 120000,
      expenseEndings: [ending],
    });
    expect(spend(i, 2036)).toBeCloseTo(100000, 0);
  });

  it("at the retirement year itself", () => {
    const i = base({
      decumulationAnnualExpenses: 120000,
      expenseEndings: [{ ...ending, year: 2036 }],
    });
    expect(spend(i, 2036)).toBeCloseTo(100000, 0);
  });

  it("after retirement: retirement spending drops that year", () => {
    const i = base({ expenseEndings: [{ ...ending, year: 2040 }] });
    expect(spend(i, 2039)).toBeCloseTo(100000, 0);
    expect(spend(i, 2040)).toBeCloseTo(80000, 0);
  });

  it("raises what the plan keeps in retirement", () => {
    const with_ = calculateProjection(base({ expenseEndings: [ending] }));
    const without = calculateProjection(base());
    expect(with_.projectionByYear.at(-1)!.retirementBalance).toBeGreaterThan(
      without.projectionByYear.at(-1)!.retirementBalance,
    );
  });

  it("a figure typed in for a year stays as typed", () => {
    const i = base({
      budgetOverrides: [{ year: 2029, value: 10000 }],
      expenseEndings: [ending],
    });
    expect(spend(i, 2029)).toBeCloseTo(120000, 0);
    expect(spend(i, 2030)).toBeCloseTo(120000, 0);
  });

  it("a figure typed for a year before the projection carries nothing: the loan still ends", () => {
    const i = base({
      budgetOverrides: [{ year: 2024, value: 10000 }],
      expenseEndings: [ending],
    });
    expect(spend(i, 2029)).toBeCloseTo(100000, 0);
    expect(spend(i, 2030)).toBeCloseTo(80000, 0);
  });

  it("a retired start: a figure typed between retiring and the projection carries nothing", () => {
    const i = base({
      withdrawalsStartYear: 2024,
      budgetOverrides: [{ year: 2025, value: 10000 }],
      expenseEndings: [{ ...ending, year: 2030 }],
    });
    expect(spend(i, 2029)).toBeCloseTo(100000, 0);
    expect(spend(i, 2030)).toBeCloseTo(80000, 0);
  });

  it("the stated retirement need takes the same cut (Coast FIRE reads it)", () => {
    const r = calculateProjection(
      base({ decumulationAnnualExpenses: 120000, expenseEndings: [ending] }),
    );
    expect(r.firstDecumulationYearStatedNeed).toBeCloseTo(100000, 0);
  });
});
