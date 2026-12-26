/**
 * Engine regression pins for the Guardrails (Guyton-Klinger) strategy:
 * both guardrails, the loss-year rule, a typed budget year, an RMD above
 * the strategy's spending, and year 1's start from the stated budget.
 *
 * Each case records what the code produced when it was written (its `toBe`
 * figures and a metrics snapshot). These are regression pins, not reviewed
 * answers; `engine-snapshot.test.ts` says more. The input and metrics are
 * in `engine-snapshot-helpers.ts`.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { shippedTaxTables } from "../../helpers/tax-data";
import { onePerson } from "../../fixtures/engine-people";
import { expectFirstRmdAndClaimYears } from "../fixtures/retirement-milestones";
import { AS_OF, extractMetrics, makeInput } from "./engine-snapshot-helpers";

describe("engine snapshot parity", () => {
  it("fixture 32: Guyton-Klinger — upper guardrail triggers spending increase", () => {
    // Strong returns make currentRate < initialRate × upperGuardrail → spending increases
    const input = makeInput({
      currentAge: 66,
      retirementYear: AS_OF.getFullYear() - 1,
      projectionEndYear: AS_OF.getFullYear() + 29,
      currentSalary: 0,
      annualExpenses: 60000,
      decumulationAnnualExpenses: 60000,
      returnRates: [{ label: "10%", rate: 0.1 }], // strong returns
      startingBalances: {
        preTax: 700000,
        taxFree: 300000,
        afterTax: 200000,
        afterTaxBasis: 120000,
        hsa: 30000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 600000,
          roth: 200000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 30000 },
        ira: {
          structure: "roth_traditional",
          traditional: 100000,
          roth: 100000,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 200000,
          basis: 120000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "401k", "ira", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        withdrawalStrategy: "guyton_klinger",
        strategyParams: {
          guyton_klinger: {
            upperGuardrail: 0.8,
            lowerGuardrail: 1.2,
            increasePercent: 0.1,
            decreasePercent: 0.1,
            skipInflationAfterLoss: true,
          },
        },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
    });
    const result = calculateProjection(input);
    // The guardrail this fixture is named for still fires.
    expect(
      result.projectionByYear.some(
        (y) => y.phase === "decumulation" && y.strategyAction === "increase",
      ),
    ).toBe(true);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(63829.79);
    expect(metrics.finalYear?.allAccountsBalance).toBe(9866158.19);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 33: Guyton-Klinger — lower guardrail triggers spending decrease", () => {
    // Poor returns make currentRate > initialRate × lowerGuardrail → spending decreases.
    // Each cut is 10% of the portfolio draw (Guyton-Klinger's rule), which
    // at 2% returns doesn't stop the drain — the plan runs out (final 0).
    // Cutting 10% of all spending, Social Security's share included, used
    // to over-cut and leave $331k.
    const input = makeInput({
      currentAge: 66,
      retirementYear: AS_OF.getFullYear() - 1,
      projectionEndYear: AS_OF.getFullYear() + 29,
      currentSalary: 0,
      annualExpenses: 80000,
      decumulationAnnualExpenses: 80000,
      returnRates: [{ label: "2%", rate: 0.02 }], // poor returns
      startingBalances: {
        preTax: 530000,
        taxFree: 70000,
        afterTax: 100000,
        afterTaxBasis: 60000,
        hsa: 20000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 450000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 20000 },
        ira: { structure: "roth_traditional", traditional: 80000, roth: 20000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 100000,
          basis: 60000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.05,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "401k", "ira", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        withdrawalStrategy: "guyton_klinger",
        strategyParams: {
          guyton_klinger: {
            upperGuardrail: 0.8,
            lowerGuardrail: 1.2,
            increasePercent: 0.1,
            decreasePercent: 0.1,
            skipInflationAfterLoss: true,
          },
        },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
    });
    const result = calculateProjection(input);
    // The guardrail this fixture is named for still fires.
    expect(
      result.projectionByYear.some(
        (y) => y.phase === "decumulation" && y.strategyAction === "decrease",
      ),
    ).toBe(true);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(85106.39);
    expect(metrics.finalYear?.allAccountsBalance).toBe(0);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 34: Guyton-Klinger — a 1% return below inflation is no loss year, so no raise is skipped", () => {
    // skipInflationAfterLoss = true, but the rule needs a negative return: a flat 1% never triggers it
    const input = makeInput({
      currentAge: 67,
      retirementYear: AS_OF.getFullYear() - 2,
      projectionEndYear: AS_OF.getFullYear() + 23,
      currentSalary: 0,
      annualExpenses: 55000,
      decumulationAnnualExpenses: 55000,
      inflationRate: 0.03,
      returnRates: [{ label: "1%", rate: 0.01 }], // below inflation, but not a loss
      startingBalances: {
        preTax: 450000,
        taxFree: 150000,
        afterTax: 80000,
        afterTaxBasis: 50000,
        hsa: 20000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 400000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 20000 },
        ira: { structure: "roth_traditional", traditional: 50000, roth: 50000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 80000,
          basis: 50000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "401k", "ira", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        withdrawalStrategy: "guyton_klinger",
        strategyParams: {
          guyton_klinger: {
            upperGuardrail: 0.8,
            lowerGuardrail: 1.2,
            increasePercent: 0.1,
            decreasePercent: 0.1,
            skipInflationAfterLoss: true,
          },
        },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(27265.69);
    expect(metrics.finalYear?.allAccountsBalance).toBe(0);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 35: Guardrails with a typed budget year in 2028, at a flat 3% with no loss year (recorded figures only)", () => {
    const input = makeInput({
      currentAge: 68,
      retirementYear: AS_OF.getFullYear() - 3,
      projectionEndYear: AS_OF.getFullYear() + 22,
      currentSalary: 0,
      annualExpenses: 60000,
      decumulationAnnualExpenses: 60000,
      returnRates: [{ label: "3%", rate: 0.03 }],
      budgetOverrides: [
        { year: 2028, value: 5500, notes: "Cut budget after market dip" },
      ],
      startingBalances: {
        preTax: 360000,
        taxFree: 140000,
        afterTax: 80000,
        afterTaxBasis: 50000,
        hsa: 15000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 300000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 15000 },
        ira: { structure: "roth_traditional", traditional: 60000, roth: 40000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 80000,
          basis: 50000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "401k", "ira", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        withdrawalStrategy: "guyton_klinger",
        strategyParams: {
          guyton_klinger: {
            upperGuardrail: 0.8,
            lowerGuardrail: 1.2,
            increasePercent: 0.1,
            decreasePercent: 0.1,
            skipInflationAfterLoss: true,
          },
        },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(32563.7);
    expect(metrics.finalYear?.allAccountsBalance).toBe(0);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 56: an RMD above Guardrails spending leaves the spending as it was, from $2M at 75 (key: strategies/GK-RMD)", () => {
    // Very large traditional balance → RMD forces withdrawals above G-K spending level
    const input = makeInput({
      currentAge: 75,
      people: onePerson(1950),
      retirementYear: AS_OF.getFullYear() - 10,
      projectionEndYear: AS_OF.getFullYear() + 20,
      birthYear: 1950,
      currentSalary: 0,
      annualExpenses: 40000,
      decumulationAnnualExpenses: 40000,
      socialSecurityAnnual: 30000,
      ssStartAge: 70,
      startingBalances: {
        preTax: 2000000,
        taxFree: 50000,
        afterTax: 50000,
        afterTaxBasis: 30000,
        hsa: 10000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 1500000,
          roth: 0,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 10000 },
        ira: {
          structure: "roth_traditional",
          traditional: 500000,
          roth: 50000,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 50000,
          basis: 30000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "401k", "ira", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        withdrawalStrategy: "guyton_klinger",
        strategyParams: {
          guyton_klinger: {
            upperGuardrail: 0.8,
            lowerGuardrail: 1.2,
            increasePercent: 0.1,
            decreasePercent: 0.1,
            skipInflationAfterLoss: true,
          },
        },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.24,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(21210.53);
    expect(metrics.finalYear?.allAccountsBalance).toBe(6136256.18);
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 57: an RMD above Guardrails spending leaves the spending as it was, from $1.5M at 76 (key: strategies/GK-RMD)", () => {
    // Moderate traditional balance but G-K would suggest low spending — RMD overrides
    const input = makeInput({
      currentAge: 76,
      retirementYear: AS_OF.getFullYear() - 11,
      projectionEndYear: AS_OF.getFullYear() + 19,
      birthYear: 1949,
      currentSalary: 0,
      annualExpenses: 35000,
      decumulationAnnualExpenses: 35000,
      socialSecurityAnnual: 25000,
      ssStartAge: 70,
      returnRates: [{ label: "5%", rate: 0.05 }],
      startingBalances: {
        preTax: 1500000,
        taxFree: 30000,
        afterTax: 40000,
        afterTaxBasis: 25000,
        hsa: 8000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 1200000,
          roth: 0,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 8000 },
        ira: {
          structure: "roth_traditional",
          traditional: 300000,
          roth: 30000,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 40000,
          basis: 25000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.035,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "401k", "ira", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        withdrawalStrategy: "guyton_klinger",
        strategyParams: {
          guyton_klinger: {
            upperGuardrail: 0.8,
            lowerGuardrail: 1.2,
            increasePercent: 0.1,
            decreasePercent: 0.1,
            skipInflationAfterLoss: true,
          },
        },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(18814.1);
    expect(metrics.finalYear?.allAccountsBalance).toBe(2873482.09);
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  // A Guyton-Klinger household whose stated budget is far below
  // withdrawalRate x balance: year 1 spends the budget, never the rate.
  const budgetSeededGkInput = () =>
    makeInput({
      currentAge: 60,
      retirementYear: AS_OF.getFullYear() + 5,
      projectionEndYear: AS_OF.getFullYear() + 15,
      currentSalary: 0,
      annualExpenses: 85000,
      decumulationAnnualExpenses: 85000,
      startingBalances: {
        preTax: 1000000,
        taxFree: 500000,
        afterTax: 300000,
        afterTaxBasis: 200000,
        hsa: 200000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 1000000,
          roth: 0,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 200000 },
        ira: { structure: "roth_traditional", traditional: 0, roth: 500000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 300000,
          basis: 200000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.05,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["401k", "ira", "brokerage", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        withdrawalStrategy: "guyton_klinger",
        strategyParams: {
          guyton_klinger: {
            upperGuardrail: 0.8,
            lowerGuardrail: 1.2,
            increasePercent: 0.1,
            decreasePercent: 0.1,
            skipInflationAfterLoss: true,
          },
        },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.24,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
    });

  // Fixture 34's 1% return never goes below zero, so its skipInflationAfterLoss
  // never fires. This household loses 5% every year: after the first
  // decumulation year the loss-year rule is live.
  const lossYearInput = (skipInflationAfterLoss: boolean) =>
    makeInput({
      currentAge: 67,
      retirementYear: AS_OF.getFullYear() - 2,
      projectionEndYear: AS_OF.getFullYear() + 8,
      currentSalary: 0,
      annualExpenses: 55000,
      decumulationAnnualExpenses: 55000,
      inflationRate: 0.03,
      returnRates: [{ label: "-5%", rate: -0.05 }],
      startingBalances: {
        preTax: 900000,
        taxFree: 300000,
        afterTax: 160000,
        afterTaxBasis: 100000,
        hsa: 40000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 800000,
          roth: 200000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 40000 },
        ira: {
          structure: "roth_traditional",
          traditional: 100000,
          roth: 100000,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 160000,
          basis: 100000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "401k", "ira", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        withdrawalStrategy: "guyton_klinger",
        strategyParams: {
          guyton_klinger: {
            // Guardrails wide enough that only the loss-year rule moves spending.
            upperGuardrail: 0.01,
            lowerGuardrail: 100,
            increasePercent: 0.1,
            decreasePercent: 0.1,
            skipInflationAfterLoss,
          },
        },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
    });

  it("fixture 72: Guyton-Klinger — a year after a loss spends last year's amount; with the rule off it grows with inflation", () => {
    const spendingByYear = (skip: boolean) =>
      calculateProjection(lossYearInput(skip))
        .projectionByYear.filter(
          (y): y is Extract<typeof y, { phase: "decumulation" }> =>
            y.phase === "decumulation",
        )
        .map((y) => y.projectedExpenses);
    const skipping = spendingByYear(true);
    const growing = spendingByYear(false);
    expect(skipping.length).toBeGreaterThan(3);
    // The first decumulation year has no prior year to judge. Every year
    // after it follows a loss, so spending stays at the stated $55,000.
    for (const spending of skipping.slice(1)) {
      expect(spending).toBe(55000);
    }
    // With the rule off, the same years grow 3% a year from the stated budget.
    for (const [index, spending] of growing.slice(1).entries()) {
      expect(spending).toBeCloseTo(55000 * 1.03 ** (index + 1), 0);
    }
  });

  it("fixture 71: a Guyton-Klinger year 1 starts from the stated budget, inflated to the retirement year", () => {
    const result = calculateProjection(budgetSeededGkInput());
    const decYears = result.projectionByYear.filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation",
    );
    // The $85k budget inflated to the retirement year, below 5% of the
    // balance (about $100k).
    expect(decYears[0]!.projectedExpenses).toBeGreaterThan(85000);
    expect(decYears[0]!.projectedExpenses).toBeLessThan(100000);
    const metrics = extractMetrics(result);
    expect(metrics).toMatchSnapshot();
  });
});
