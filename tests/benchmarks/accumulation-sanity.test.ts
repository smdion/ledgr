/**
 * Accumulation Sanity Tests
 *
 * Validates the deterministic projection engine against hand-calculable
 * financial formulas: compound growth, future value of annuity, salary
 * growth, expense inflation, and simple depletion.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { FINANCIAL_MATH_CASES } from "@/lib/config/validation-benchmarks";
import {
  makePureGrowthInput,
  makeStandardInput,
  AS_OF,
  expectWithin,
} from "./benchmark-helpers";

type FinancialMathCaseId = (typeof FINANCIAL_MATH_CASES)[number]["id"];

/** Each formula case's engine figure. The cases and their bounds live in
 *  src/lib/config/validation-benchmarks.ts, which Methodology → Validation shows. */
const ENGINE_FIGURE: Record<FinancialMathCaseId, () => number> = {
  // The engine may pro-rate the first year from asOfDate.
  "compound-growth": () => {
    const input = makePureGrowthInput({
      currentAge: 35,
      withdrawalsStartYear: AS_OF.getFullYear() + 10,
      // Ten rows, ten years of growth: the end year runs.
      projectionEndYear: AS_OF.getFullYear() + 9,
      returnRates: [{ label: "7%", rate: 0.07 }],
      startingBalances: {
        preTax: 0,
        taxFree: 0,
        hsa: 0,
        afterTax: 100000,
        afterTaxBasis: 100000,
      },
    });
    return calculateProjection(input).projectionByYear.at(-1)!
      .allAccountsBalance;
  },
  "rule-of-72": () => {
    const input = makePureGrowthInput({
      currentAge: 35,
      withdrawalsStartYear: AS_OF.getFullYear() + 7,
      projectionEndYear: AS_OF.getFullYear() + 7,
      returnRates: [{ label: "10%", rate: 0.1 }],
    });
    return calculateProjection(input).projectionByYear.at(-1)!
      .allAccountsBalance;
  },
  // The last working year's salary (the engine computes it at year start).
  "salary-growth": () => {
    const input = makeStandardInput({
      currentAge: 35,
      withdrawalsStartYear: AS_OF.getFullYear() + 30,
      projectionEndYear: AS_OF.getFullYear() + 30,
    });
    return calculateProjection(input)
      .projectionByYear.filter((y) => y.phase === "accumulation")
      .at(-1)!.projectedSalary;
  },
  // The first retirement year's expenses.
  "expense-inflation": () => {
    const input = makeStandardInput({
      currentAge: 35,
      withdrawalsStartYear: AS_OF.getFullYear() + 30,
      projectionEndYear: AS_OF.getFullYear() + 55,
    });
    return calculateProjection(input).projectionByYear.find(
      (y) => y.phase === "decumulation",
    )!.projectedExpenses;
  },
  // $1M / $40k = 25 years: the money runs out at 90.
  "simple-depletion": () => {
    const input = makePureGrowthInput({
      currentAge: 65,
      withdrawalsStartYear: AS_OF.getFullYear() + 0,
      projectionEndYear: AS_OF.getFullYear() + 30,
      returnRates: [{ label: "0%", rate: 0 }],
      startingBalances: {
        preTax: 0,
        taxFree: 0,
        hsa: 0,
        afterTax: 1000000,
        afterTaxBasis: 1000000,
      },
      startingAccountBalances: {
        "401k": { structure: "roth_traditional", traditional: 0, roth: 0 },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 0 },
        ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
        brokerage: {
          structure: "basis_tracking",
          balance: 1000000,
          basis: 1000000,
        },
      },
      annualExpenses: 40000,
      decumulationAnnualExpenses: 40000,
      inflationRate: 0,
      socialSecurityAnnual: 0,
      ssStartAge: 99,
    });
    const age = calculateProjection(input).retirementDepletionAge;
    expect(age).not.toBeNull();
    return age!;
  },
};

describe("Accumulation sanity — deterministic math", () => {
  it.each(FINANCIAL_MATH_CASES.map((c) => [`${c.label}: ${c.input}`, c]))(
    "%s",
    (_name, c) => {
      const figure = ENGINE_FIGURE[c.id]();
      expectWithin(figure, c.accepts);
      expect(Math.round(figure), "the page's result").toBe(c.result);
    },
  );

  describe("Accumulation with contributions (FV of annuity sanity)", () => {
    it("standard fixture accumulates to reasonable range at retirement", () => {
      const input = makeStandardInput();
      const result = calculateProjection(input);

      // Find retirement year balance
      const retYear = result.projectionByYear.find(
        (y) => y.phase === "decumulation",
      );

      // Starting $195k + ~$37k/yr contributions at ~7% for 30 years
      // Conservative: should be at least $1.5M
      // Generous: shouldn't exceed $8M
      expect(retYear!.allAccountsBalance).toBeGreaterThan(1_500_000);
      expect(retYear!.allAccountsBalance).toBeLessThan(8_000_000);
    });

    it("higher salary with higher contributions produces larger balance", () => {
      const lowSalary = makeStandardInput({ currentSalary: 100000 });
      const highSalary = makeStandardInput({ currentSalary: 200000 });

      const lowResult = calculateProjection(lowSalary);
      const highResult = calculateProjection(highSalary);

      const lowRet = lowResult.projectionByYear.find(
        (y) => y.phase === "decumulation",
      );
      const highRet = highResult.projectionByYear.find(
        (y) => y.phase === "decumulation",
      );

      expect(highRet!.allAccountsBalance).toBeGreaterThan(
        lowRet!.allAccountsBalance,
      );
    });
  });

  describe("Social Security timing", () => {
    it("SS income is zero before ssStartAge and non-zero after", () => {
      const input = makeStandardInput({
        socialSecurityAnnual: 36000,
        ssStartAge: 67,
      });
      const result = calculateProjection(input);

      const beforeSS = result.projectionByYear.find(
        (y) => y.phase === "decumulation" && y.age === 66,
      );
      const afterSS = result.projectionByYear.find(
        (y) => y.phase === "decumulation" && y.age === 67,
      );

      if (beforeSS && beforeSS.phase === "decumulation") {
        expect(beforeSS.ssIncome).toBe(0);
      }
      if (afterSS && afterSS.phase === "decumulation") {
        expect(afterSS.ssIncome).toBeGreaterThan(0);
      }
    });
  });

  describe("Return rate sensitivity", () => {
    it("higher return rate produces higher terminal balance", () => {
      const low = makePureGrowthInput({
        returnRates: [{ label: "4%", rate: 0.04 }],
      });
      const high = makePureGrowthInput({
        returnRates: [{ label: "10%", rate: 0.1 }],
      });

      const lowResult = calculateProjection(low);
      const highResult = calculateProjection(high);

      const lowEnd =
        lowResult.projectionByYear[lowResult.projectionByYear.length - 1]!
          .allAccountsBalance;
      const highEnd =
        highResult.projectionByYear[highResult.projectionByYear.length - 1]!
          .allAccountsBalance;

      expect(highEnd).toBeGreaterThan(lowEnd);
    });
  });
});
