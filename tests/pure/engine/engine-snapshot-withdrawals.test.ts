/**
 * Engine regression pins for withdrawal routing and overrides: the
 * waterfall, percentage and bracket-filling modes, their caps, and saving
 * and withdrawal overrides over a projection.
 *
 * Each case records what the code produced when it was written (its `toBe`
 * figures and a metrics snapshot). These are regression pins, not reviewed
 * answers; `engine-snapshot.test.ts` says more. The input and metrics are
 * in `engine-snapshot-helpers.ts`.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { shippedTaxTables } from "../../helpers/tax-data";
import {
  AS_OF,
  carriedBudget,
  extractMetrics,
  makeInput,
} from "./engine-snapshot-helpers";

describe("engine snapshot parity", () => {
  it("fixture 7: bracket filling routing mode", () => {
    const input = makeInput({
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "bracket_filling",
        withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
      startingBalances: {
        preTax: 350000,
        taxFree: 100000,
        afterTax: 100000,
        afterTaxBasis: 60000,
        hsa: 40000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 250000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 40000 },
        ira: {
          structure: "roth_traditional",
          traditional: 100000,
          roth: 50000,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 100000,
          basis: 60000,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(47722070.28);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 8: life change overrides — salary and budget mid-projection", () => {
    // Salary doubles at age 40 (year 2030), budget bumps at age 50 (year 2040)
    const input = makeInput({
      salaryOverrides: [{ year: 2030, value: 200000, notes: "Promotion" }],
      budgetOverrides: [
        { year: 2040, value: 8000, notes: "Empty nest — monthly $8k" },
      ],
      decumulationAnnualExpenses: carriedBudget(
        8000,
        2040,
        AS_OF.getFullYear() + 30,
        0.025,
      ),
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(178252.08);
    expect(metrics.finalYear?.allAccountsBalance).toBe(35669835.21);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 9: decumulation override with reset:true reverts to defaults", () => {
    // Drop withdrawal rate at age 70, then reset to defaults at age 80
    const input = makeInput({
      decumulationOverrides: [
        {
          year: 2060,
          notes: "Conservative early retirement",
        },
        { year: 2070, reset: true, notes: "Revert to defaults" },
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(30456087.82);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 10: bracket-filling withdrawal with rothBracketTarget on override", () => {
    // bracket_filling mode at defaults; override sets rothConversionTarget at age 70
    const input = makeInput({
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "bracket_filling",
        withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
      decumulationOverrides: [
        {
          year: 2060,
          rothConversionTarget: 0.12,
          notes: "Convert up to 12% bracket",
        },
      ],
      startingBalances: {
        preTax: 410000,
        taxFree: 70000,
        afterTax: 80000,
        afterTaxBasis: 50000,
        hsa: 30000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 350000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 30000 },
        ira: { structure: "roth_traditional", traditional: 60000, roth: 20000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 80000,
          basis: 50000,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(47722070.54);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 11: waterfall withdrawal order — brokerage first", () => {
    // Drain taxable brokerage first to defer tax-deferred accounts
    const input = makeInput({
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "ira", "401k", "hsa", "403b"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
      startingBalances: {
        preTax: 250000,
        taxFree: 80000,
        afterTax: 200000,
        afterTaxBasis: 120000,
        hsa: 40000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 200000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 40000 },
        ira: { structure: "roth_traditional", traditional: 50000, roth: 30000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 200000,
          basis: 120000,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(173692.87);
    expect(metrics.finalYear?.allAccountsBalance).toBe(47943185.15);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 12: percentage withdrawal mode", () => {
    const input = makeInput({
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "percentage",
        withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
        withdrawalSplits: {
          "401k": 0.4,
          "403b": 0,
          ira: 0.3,
          brokerage: 0.2,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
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
    expect(result.sustainableWithdrawal).toBe(188600.39);
    // Age 73 was $24.7k short of spending: the tax gross-up now funds what
    // routing delivers, and the percentage router places the excess of an
    // emptied account instead of dropping it — no year falls short.
    expect(metrics.finalYear?.allAccountsBalance).toBe(31248092.76);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 42: Multiple saving + withdrawal + life change overrides in same projection", () => {
    const input = makeInput({
      currentAge: 45,
      retirementYear: AS_OF.getFullYear() + 15,
      projectionEndYear: AS_OF.getFullYear() + 45,
      currentSalary: 200000,
      accumulationOverrides: [
        { year: 2030, contributionRate: 0.35, notes: "Kids leave home" },
        {
          year: 2035,
          contributionRate: 0.4,
          routingMode: "percentage",
          accountSplits: {
            "401k": 0.5,
            "403b": 0,
            hsa: 0.1,
            ira: 0.15,
            brokerage: 0.25,
          },
          notes: "Max savings push",
        },
      ],
      salaryOverrides: [{ year: 2032, value: 250000, notes: "Promotion" }],
      budgetOverrides: [
        { year: 2030, value: 5000, notes: "Lower budget after kids" },
      ],
      decumulationAnnualExpenses: carriedBudget(
        5000,
        2030,
        AS_OF.getFullYear() + 15,
        0.025,
      ),
      decumulationOverrides: [
        {
          year: 2040,
          notes: "Conservative early retirement",
        },
        { year: 2050, notes: "Loosen up at 70" },
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(98468.03);
    expect(metrics.finalYear?.allAccountsBalance).toBe(14261772.55);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 47: Waterfall withdrawal with rothBracketTarget overlay", () => {
    const input = makeInput({
      currentAge: 66,
      retirementYear: AS_OF.getFullYear() - 1,
      projectionEndYear: AS_OF.getFullYear() + 24,
      currentSalary: 0,
      filingStatus: "MFJ",
      annualExpenses: 70000,
      decumulationAnnualExpenses: 70000,
      startingBalances: {
        preTax: 550000,
        taxFree: 150000,
        afterTax: 150000,
        afterTaxBasis: 80000,
        hsa: 30000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 450000,
          roth: 50000,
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
          balance: 150000,
          basis: 80000,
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
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
          rothBracketTarget: 0.12,
          taxBrackets: [
            { threshold: 0, baseWithholding: 0, rate: 0.1 },
            { threshold: 23200, baseWithholding: 2320, rate: 0.12 },
            { threshold: 94300, baseWithholding: 10852, rate: 0.22 },
            { threshold: 201050, baseWithholding: 34337, rate: 0.24 },
          ],
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(78912.72);
    expect(metrics.finalYear?.allAccountsBalance).toBe(1195306.79);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 48: Override: accountCaps + taxTypeCaps active simultaneously", () => {
    const input = makeInput({
      currentAge: 35,
      retirementYear: AS_OF.getFullYear() + 30,
      projectionEndYear: AS_OF.getFullYear() + 55,
      currentSalary: 200000,
      accumulationOverrides: [
        {
          year: 2028,
          accountCaps: { "401k": 15000, ira: 5000 },
          taxTypeCaps: { roth: 20000 },
          notes: "Cap both per-account and cross-account Roth",
        },
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(41623754.38);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 49: Override: reset: true followed by new override in later year", () => {
    const input = makeInput({
      currentAge: 35,
      retirementYear: AS_OF.getFullYear() + 30,
      projectionEndYear: AS_OF.getFullYear() + 55,
      currentSalary: 150000,
      accumulationOverrides: [
        { year: 2028, contributionRate: 0.4, notes: "Aggressive savings" },
        { year: 2032, reset: true, notes: "Revert to defaults" },
        { year: 2035, contributionRate: 0.3, notes: "Moderate post-reset" },
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(37042039.38);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 51: Zero-balance account category with active withdrawal routing", () => {
    const input = makeInput({
      currentAge: 67,
      retirementYear: AS_OF.getFullYear() - 2,
      projectionEndYear: AS_OF.getFullYear() + 23,
      currentSalary: 0,
      annualExpenses: 50000,
      decumulationAnnualExpenses: 50000,
      startingBalances: {
        preTax: 300000,
        taxFree: 100000,
        afterTax: 0,
        afterTaxBasis: 0,
        hsa: 0,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 200000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 0 },
        ira: { structure: "roth_traditional", traditional: 100000, roth: 0 },
        brokerage: { structure: "basis_tracking", balance: 0, basis: 0 },
      },
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "hsa", "401k", "ira"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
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
    expect(result.sustainableWithdrawal).toBe(26579.48);
    expect(metrics.finalYear?.allAccountsBalance).toBe(108763.61);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 53: Waterfall withdrawal with explicit Roth preference + rothBracketTarget", () => {
    const input = makeInput({
      currentAge: 66,
      retirementYear: AS_OF.getFullYear() - 1,
      projectionEndYear: AS_OF.getFullYear() + 24,
      currentSalary: 0,
      filingStatus: "MFJ",
      annualExpenses: 65000,
      decumulationAnnualExpenses: 65000,
      startingBalances: {
        preTax: 200000,
        taxFree: 300000,
        afterTax: 100000,
        afterTaxBasis: 60000,
        hsa: 25000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 200000,
          roth: 200000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 25000 },
        ira: { structure: "roth_traditional", traditional: 0, roth: 100000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 100000,
          basis: 60000,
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
        withdrawalTaxPreference: { "401k": "roth", ira: "roth" },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
          rothBracketTarget: 0.12,
          taxBrackets: [
            { threshold: 0, baseWithholding: 0, rate: 0.1 },
            { threshold: 23200, baseWithholding: 2320, rate: 0.12 },
            { threshold: 94300, baseWithholding: 10852, rate: 0.22 },
          ],
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(65000);
    expect(metrics.finalYear?.allAccountsBalance).toBe(558286.04);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 58: Convergence loop with withdrawalAccountCaps active", () => {
    const input = makeInput({
      currentAge: 67,
      retirementYear: AS_OF.getFullYear() - 2,
      projectionEndYear: AS_OF.getFullYear() + 23,
      currentSalary: 0,
      annualExpenses: 80000,
      decumulationAnnualExpenses: 80000,
      startingBalances: {
        preTax: 450000,
        taxFree: 150000,
        afterTax: 200000,
        afterTaxBasis: 120000,
        hsa: 30000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 350000,
          roth: 50000,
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
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
      decumulationOverrides: [
        {
          year: 2028,
          withdrawalAccountCaps: { "401k": 20000, ira: 15000 },
          notes: "Cap traditional withdrawals to manage tax bracket",
        },
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(53970.22);
    expect(metrics.finalYear?.allAccountsBalance).toBe(1474012.66);
    expect(metrics).toMatchSnapshot();
  });
});
