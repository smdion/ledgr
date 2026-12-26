/**
 * Engine regression pins for tax: Social Security taxation, the capital
 * gains brackets, Roth conversions and IRMAA awareness.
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
  it("fixture 21: SS torpedo — MFJ filing status", () => {
    // With MFJ filing status, SS taxation thresholds differ from Single
    const input = makeInput({
      currentAge: 60,
      retirementYear: AS_OF.getFullYear() + 5,
      projectionEndYear: AS_OF.getFullYear() + 30,
      filingStatus: "MFJ",
      socialSecurityAnnual: 48000,
      ssStartAge: 67,
      annualExpenses: 70000,
      decumulationAnnualExpenses: 70000,
      currentSalary: 0,
      startingBalances: {
        preTax: 580000,
        taxFree: 120000,
        afterTax: 80000,
        afterTaxBasis: 50000,
        hsa: 30000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 500000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 30000 },
        ira: { structure: "roth_traditional", traditional: 80000, roth: 20000 },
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
    expect(result.sustainableWithdrawal).toBe(101536.63);
    expect(metrics.finalYear?.allAccountsBalance).toBe(2186630.81);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 22: SS torpedo — Single filing status", () => {
    const input = makeInput({
      currentAge: 60,
      retirementYear: AS_OF.getFullYear() + 5,
      projectionEndYear: AS_OF.getFullYear() + 30,
      filingStatus: "Single",
      socialSecurityAnnual: 24000,
      ssStartAge: 67,
      annualExpenses: 55000,
      decumulationAnnualExpenses: 55000,
      currentSalary: 0,
      startingBalances: {
        preTax: 390000,
        taxFree: 70000,
        afterTax: 40000,
        afterTaxBasis: 25000,
        hsa: 20000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 350000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 20000 },
        ira: { structure: "roth_traditional", traditional: 40000, roth: 20000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 40000,
          basis: 25000,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(79778.79);
    expect(metrics.finalYear?.allAccountsBalance).toBe(+0);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 23: SS income = 0 (no Social Security)", () => {
    const input = makeInput({
      socialSecurityAnnual: 0,
      ssStartAge: 67,
      annualExpenses: 65000,
      decumulationAnnualExpenses: 65000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(174797.29);
    expect(metrics.finalYear?.allAccountsBalance).toBe(25787834.75);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 24: no filing status — taxable Social Security is a flat 85% (key: tax/TAX15-FLAT)", () => {
    // Omit filingStatus entirely; engine should use flat 85% SS inclusion
    const input = makeInput({
      socialSecurityAnnual: 36000,
      ssStartAge: 67,
      annualExpenses: 60000,
      decumulationAnnualExpenses: 60000,
      // filingStatus intentionally omitted
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(161351.35);
    expect(metrics.finalYear?.allAccountsBalance).toBe(33454034.69);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 25: LTCG 0% zone — low income retiree stays in 0% bracket", () => {
    // Low annual expenses + modest SS → expect 0% LTCG rate on brokerage withdrawals
    const input = makeInput({
      currentAge: 65,
      retirementYear: AS_OF.getFullYear() + 0,
      projectionEndYear: AS_OF.getFullYear() + 25,
      filingStatus: "MFJ",
      currentSalary: 0,
      socialSecurityAnnual: 30000,
      ssStartAge: 65,
      annualExpenses: 40000,
      decumulationAnnualExpenses: 40000,
      startingBalances: {
        preTax: 100000,
        taxFree: 50000,
        afterTax: 300000,
        afterTaxBasis: 200000,
        hsa: 20000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 80000,
          roth: 20000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 20000 },
        ira: { structure: "roth_traditional", traditional: 20000, roth: 30000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 300000,
          basis: 200000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "ira", "401k", "hsa", "403b"],
        withdrawalSplits: {
          "401k": 0.2,
          "403b": 0,
          ira: 0.2,
          brokerage: 0.5,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.12,
          roth: 0,
          hsa: 0,
          brokerage: 0.0,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(10000);
    expect(metrics.finalYear?.allAccountsBalance).toBe(1774210.95);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 26: LTCG 15%/20% zone — higher income retiree", () => {
    const input = makeInput({
      currentAge: 65,
      retirementYear: AS_OF.getFullYear() + 0,
      projectionEndYear: AS_OF.getFullYear() + 25,
      filingStatus: "MFJ",
      currentSalary: 0,
      socialSecurityAnnual: 48000,
      ssStartAge: 65,
      annualExpenses: 120000,
      decumulationAnnualExpenses: 120000,
      startingBalances: {
        preTax: 500000,
        taxFree: 200000,
        afterTax: 800000,
        afterTaxBasis: 400000,
        hsa: 50000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 400000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 50000 },
        ira: {
          structure: "roth_traditional",
          traditional: 100000,
          roth: 100000,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 800000,
          basis: 400000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["brokerage", "401k", "ira", "hsa", "403b"],
        withdrawalSplits: {
          "401k": 0.25,
          "403b": 0,
          ira: 0.2,
          brokerage: 0.45,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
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
    expect(result.sustainableWithdrawal).toBe(75559.91);
    expect(metrics.finalYear?.allAccountsBalance).toBe(756499.21);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 27: Roth conversion enabled via filingStatus — converts from brokerage proceeds", () => {
    // filingStatus triggers automatic Roth conversion logic in the engine
    const input = makeInput({
      currentAge: 55,
      retirementYear: AS_OF.getFullYear() + 10,
      projectionEndYear: AS_OF.getFullYear() + 35,
      filingStatus: "MFJ",
      currentSalary: 120000,
      annualExpenses: 70000,
      decumulationAnnualExpenses: 70000,
      decumulationOverrides: [
        {
          year: 2035,
          rothConversionTarget: 0.22,
          notes: "Start Roth ladder at 65",
        },
      ],
      startingBalances: {
        preTax: 500000,
        taxFree: 50000,
        afterTax: 100000,
        afterTaxBasis: 60000,
        hsa: 25000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 450000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 25000 },
        ira: { structure: "roth_traditional", traditional: 50000, roth: 0 },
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
    expect(result.sustainableWithdrawal).toBe(114879.39);
    expect(metrics.finalYear?.allAccountsBalance).toBe(4053910.41);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 28: MFJ at 63, a 22% Roth conversion target with IRMAA awareness on (recorded figures only)", () => {
    const input = makeInput({
      currentAge: 63,
      retirementYear: AS_OF.getFullYear() + 2,
      projectionEndYear: AS_OF.getFullYear() + 27,
      filingStatus: "MFJ",
      enableIrmaaAwareness: true,
      currentSalary: 100000,
      socialSecurityAnnual: 36000,
      ssStartAge: 67,
      annualExpenses: 65000,
      decumulationAnnualExpenses: 65000,
      decumulationOverrides: [
        {
          year: 2027,
          rothConversionTarget: 0.22,
          notes: "Roth conversion up to 22%",
        },
      ],
      startingBalances: {
        preTax: 700000,
        taxFree: 80000,
        afterTax: 60000,
        afterTaxBasis: 35000,
        hsa: 30000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 620000,
          roth: 80000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 30000 },
        ira: { structure: "roth_traditional", traditional: 80000, roth: 0 },
        brokerage: {
          structure: "basis_tracking",
          balance: 60000,
          basis: 35000,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(87552.1);
    expect(metrics.finalYear?.allAccountsBalance).toBe(1398597.36);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 29: Roth conversion + ACA subsidy window (pre-65)", () => {
    // Early retiree age 55, no SS yet, ACA-sensitive income window
    const input = makeInput({
      currentAge: 50,
      retirementYear: AS_OF.getFullYear() + 5,
      projectionEndYear: AS_OF.getFullYear() + 40,
      filingStatus: "MFJ",
      currentSalary: 140000,
      socialSecurityAnnual: 28000,
      ssStartAge: 67,
      annualExpenses: 65000,
      decumulationAnnualExpenses: 65000,
      decumulationOverrides: [
        {
          year: 2030,
          rothConversionTarget: 0.12,
          notes: "ACA-constrained Roth ladder",
        },
      ],
      startingBalances: {
        preTax: 400000,
        taxFree: 60000,
        afterTax: 120000,
        afterTaxBasis: 70000,
        hsa: 35000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 350000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 35000 },
        ira: { structure: "roth_traditional", traditional: 50000, roth: 10000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 120000,
          basis: 70000,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(94284.02);
    expect(result.retirementDepletionYear).toBe(2051);
    expect(result.retirementDepletionAge).toBe(76);
    expect(metrics.finalYear?.allAccountsBalance).toBe(0);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 30: Roth conversion skipped — zero brokerage balance", () => {
    // No brokerage, all funds in traditional; conversion still possible from cash flow
    const input = makeInput({
      currentAge: 60,
      retirementYear: AS_OF.getFullYear() + 5,
      projectionEndYear: AS_OF.getFullYear() + 30,
      filingStatus: "Single",
      currentSalary: 80000,
      socialSecurityAnnual: 20000,
      ssStartAge: 67,
      annualExpenses: 50000,
      decumulationAnnualExpenses: 50000,
      decumulationOverrides: [
        {
          year: 2030,
          rothConversionTarget: 0.22,
          notes: "Convert when possible",
        },
      ],
      startingBalances: {
        preTax: 350000,
        taxFree: 30000,
        afterTax: 0,
        afterTaxBasis: 0,
        hsa: 15000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 320000,
          roth: 30000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 15000 },
        ira: { structure: "roth_traditional", traditional: 30000, roth: 0 },
        brokerage: { structure: "basis_tracking", balance: 0, basis: 0 },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(72526.17);
    expect(result.retirementDepletionYear).toBe(2050);
    expect(result.retirementDepletionAge).toBe(85);
    expect(metrics.finalYear?.allAccountsBalance).toBe(0);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 41: rothConversionTarget override via raw scan", () => {
    const input = makeInput({
      currentAge: 66,
      retirementYear: AS_OF.getFullYear() - 1,
      projectionEndYear: AS_OF.getFullYear() + 24,
      currentSalary: 0,
      birthYear: 1959,
      filingStatus: "MFJ",
      annualExpenses: 60000,
      decumulationAnnualExpenses: 60000,
      startingBalances: {
        preTax: 700000,
        taxFree: 100000,
        afterTax: 100000,
        afterTaxBasis: 60000,
        hsa: 25000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 600000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 25000 },
        ira: { structure: "roth_traditional", traditional: 100000, roth: 0 },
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
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
          enableRothConversions: true,
          rothConversionTarget: 0.12,
          taxBrackets: [
            { threshold: 0, baseWithholding: 0, rate: 0.1 },
            { threshold: 23200, baseWithholding: 2320, rate: 0.12 },
            { threshold: 94300, baseWithholding: 10852, rate: 0.22 },
          ],
        },
      },
      decumulationOverrides: [
        {
          year: 2030,
          rothConversionTarget: 0.22,
          notes: "Bump target to 22% bracket",
        },
        { year: 2035, rothConversionTarget: 0, notes: "Stop conversions" },
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(60000);
    // v0.11.1 CV1, as fixture 31.
    expect(metrics.finalYear?.allAccountsBalance).toBe(2264293.35);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 54: IRMAA awareness enabled, income near cliff", () => {
    const input = makeInput({
      currentAge: 66,
      retirementYear: AS_OF.getFullYear() - 1,
      projectionEndYear: AS_OF.getFullYear() + 24,
      birthYear: 1959,
      filingStatus: "MFJ",
      currentSalary: 0,
      enableIrmaaAwareness: true,
      perPersonBirthYears: [1959, 1961],
      people: [...onePerson(1959), ...onePerson(1961, 2)],
      socialSecurityAnnual: 44000,
      ssStartAge: 66,
      annualExpenses: 90000,
      decumulationAnnualExpenses: 90000,
      startingBalances: {
        preTax: 800000,
        taxFree: 200000,
        afterTax: 300000,
        afterTaxBasis: 180000,
        hsa: 40000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 700000,
          roth: 100000,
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
          balance: 300000,
          basis: 180000,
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
          enableRothConversions: true,
          rothConversionTarget: 0.22,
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
    expect(result.sustainableWithdrawal).toBe(46102.03);
    // Same rmd-enforcement.ts residual fix
    // as fixture 31.
    // No `taxDataYear`, so IRMAA stays flat like every other table (it
    // alone used to grow from a built-in 2026; v0.9.0). v0.9.2: the
    // corrected 2026 IRMAA table, as fixture 31.
    // v0.11.1 CV1, as fixture 31.
    expect(metrics.finalYear?.allAccountsBalance).toBe(2342574.94);
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 55: IRMAA awareness disabled, income near cliff", () => {
    // Same as fixture 54 but with IRMAA awareness off — conversions unconstrained
    const input = makeInput({
      currentAge: 66,
      retirementYear: AS_OF.getFullYear() - 1,
      projectionEndYear: AS_OF.getFullYear() + 24,
      birthYear: 1959,
      filingStatus: "MFJ",
      currentSalary: 0,
      enableIrmaaAwareness: false,
      perPersonBirthYears: [1959, 1961],
      people: [...onePerson(1959), ...onePerson(1961, 2)],
      socialSecurityAnnual: 44000,
      ssStartAge: 66,
      annualExpenses: 90000,
      decumulationAnnualExpenses: 90000,
      startingBalances: {
        preTax: 800000,
        taxFree: 200000,
        afterTax: 300000,
        afterTaxBasis: 180000,
        hsa: 40000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 700000,
          roth: 100000,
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
          balance: 300000,
          basis: 180000,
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
          enableRothConversions: true,
          rothConversionTarget: 0.22,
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
    expect(result.sustainableWithdrawal).toBe(46102.03);
    // Same rmd-enforcement.ts residual fix
    // as fixture 31.
    // v0.11.1 CV1, as fixture 31.
    expect(metrics.finalYear?.allAccountsBalance).toBe(2334153.8);
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });
});
