/**
 * Engine regression pins.
 *
 * Captures calculateProjection() output for diverse fixture inputs, so a
 * refactor that changes any of it fails here and has to be explained.
 * These are regression pins, not reviewed answers: each records what the
 * code produced when it was written (its `toBe` figures included), and a
 * re-record only says the new output was accepted. The reviewed fixtures,
 * worked by hand and tied to their inputs by `reviewed.json`, are in
 * `engine-golden.test.ts`; a figure that has to be right belongs there or
 * in an answer-key file.
 *
 * This file holds the households, phases, depletion and people cases. The
 * other `engine-snapshot-*.test.ts` parts hold contributions, withdrawals,
 * RMDs, QCDs, tax and Guardrails; `engine-snapshot-helpers.ts` holds the
 * input and metrics they share.
 */
import {
  makeAccumulationDefaults,
  ON_THE_POT,
} from "../fixtures/engine-fixtures";
import { expectFirstRmdAndClaimYears } from "../fixtures/retirement-milestones";
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";

import type { ContributionSpec } from "@/lib/pure/engine/types";
import type { AccountCategory } from "@/lib/config/account-types";
import { shippedTaxTables } from "../../helpers/tax-data";
import { onePerson } from "../../fixtures/engine-people";
import { AS_OF, extractMetrics, makeInput } from "./engine-snapshot-helpers";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

describe("engine snapshot parity", () => {
  it("fixture 1: standard dual-income household", () => {
    const input = makeInput();
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // Verify structure exists
    expect(result.projectionByYear.length).toBeGreaterThan(0);
    expect(metrics.year0).not.toBeNull();
    expect(metrics.retirementYear).not.toBeNull();
    expect(metrics.finalYear).not.toBeNull();

    // T13: explicit numeric assertions on the key financial values, so a
    // failing diff reads as "sustainable withdrawal changed from X to Y"
    // instead of an opaque snapshot blob. Pinned, not reviewed (see the
    // file header).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(result.retirementDepletionYear).toBeNull();
    expect(metrics.finalYear?.allAccountsBalance).toBe(30456087.82);

    // Snapshot the key metrics
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 2: single person, no employer match", () => {
    const input = makeInput({
      currentSalary: 85000,
      employerMatchRateByCategory: {
        "401k": 0,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
      startingBalances: {
        preTax: 30000,
        taxFree: 10000,
        afterTax: 5000,
        afterTaxBasis: 3000,
        hsa: 5000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 25000,
          roth: 5000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 5000 },
        ira: { structure: "roth_traditional", traditional: 5000, roth: 5000 },
        brokerage: { structure: "basis_tracking", balance: 5000, basis: 3000 },
      },
      annualExpenses: 48000,
      decumulationAnnualExpenses: 48000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(129081.08);
    expect(metrics.finalYear?.allAccountsBalance).toBe(13561756.54);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 3: all accounts maxed, overflow to brokerage", () => {
    const input = makeInput({
      accumulationDefaults: makeAccumulationDefaults({
        contributionRate: 0.5,
        accountSplits: {
          "401k": 0.4,
          "403b": 0,
          hsa: 0.1,
          ira: 0.15,
          brokerage: 0.35,
        },
      }),
      currentSalary: 300000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // With 50% contribution rate at $300k salary, overflow SHOULD occur
    expect(result.firstOverflowYear).not.toBeNull();
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(123785877.84);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 4: retirement phase only (age > retirement age)", () => {
    const input = makeInput({
      currentAge: 67,
      retirementYear: AS_OF.getFullYear() - 2,
      projectionEndYear: AS_OF.getFullYear() + 23,
      currentSalary: 0,
      startingBalances: {
        preTax: 550000,
        taxFree: 150000,
        afterTax: 150000,
        afterTaxBasis: 80000,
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
          traditional: 150000,
          roth: 50000,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 150000,
          basis: 80000,
        },
      },
      annualExpenses: 60000,
      decumulationAnnualExpenses: 60000,
      socialSecurityAnnual: 36000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // Already retired — should be decumulation phase
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((metrics as any).year0?.phase).toBe("decumulation");
    // T13: explicit numeric assertions (see fixture 1 comment) — added
    // 2026-08-27, code review (this fixture previously relied on
    // toMatchSnapshot() alone for its financial content).
    expect(result.sustainableWithdrawal).toBe(39400);
    expect(metrics.finalYear?.allAccountsBalance).toBe(1633055.6);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 5: zero balances, zero contributions", () => {
    const input = makeInput({
      accumulationDefaults: makeAccumulationDefaults({
        contributionRate: 0,
        accountSplits: { "401k": 0, "403b": 0, hsa: 0, ira: 0, brokerage: 0 },
        taxSplits: { "401k": 0, ira: 0 },
      }),
      currentSalary: 100000,
      employerMatchRateByCategory: {
        "401k": 0,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
      startingBalances: {
        preTax: 0,
        taxFree: 0,
        afterTax: 0,
        afterTaxBasis: 0,
        hsa: 0,
      },
      startingAccountBalances: {
        "401k": { structure: "roth_traditional", traditional: 0, roth: 0 },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 0 },
        ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
        brokerage: { structure: "basis_tracking", balance: 0, basis: 0 },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((metrics as any).year0?.totalEmployee ?? 0).toBe(0);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 6: with contribution specs (per-account routing)", () => {
    const specs: ContributionSpec[] = [
      {
        category: "401k" as AccountCategory,
        name: "Traditional 401k",
        method: "percent_of_salary",
        value: 0.1,
        salaryFraction: 1,
        periodsPerYear: 26,
        baseAnnual: 15000,
        taxTreatment: "pre_tax",
        allocationPriority: 0,
        personId: 1,
        contributionAccountId: 1,
        account: ON_THE_POT,
      },
      {
        category: "401k" as AccountCategory,
        name: "Roth 401k",
        method: "percent_of_salary",
        value: 0.06,
        salaryFraction: 1,
        periodsPerYear: 26,
        baseAnnual: 9000,
        taxTreatment: "tax_free",
        allocationPriority: 0,
        personId: 1,
        contributionAccountId: 2,
        account: ON_THE_POT,
      },
      {
        category: "hsa" as AccountCategory,
        name: "HSA",
        method: "fixed_per_period",
        value: 165,
        salaryFraction: 1,
        periodsPerYear: 26,
        baseAnnual: 4290,
        taxTreatment: "hsa",
        allocationPriority: 0,
        personId: 1,
        contributionAccountId: 3,
        account: ON_THE_POT,
      },
      {
        category: "ira" as AccountCategory,
        name: "Roth IRA",
        method: "fixed_monthly",
        value: 583.33,
        salaryFraction: 1,
        periodsPerYear: 12,
        baseAnnual: 7000,
        taxTreatment: "tax_free",
        allocationPriority: 0,
        personId: 1,
        contributionAccountId: 4,
        account: ON_THE_POT,
      },
      {
        category: "brokerage" as AccountCategory,
        name: "Brokerage",
        method: "fixed_monthly",
        value: 500,
        salaryFraction: 1,
        periodsPerYear: 12,
        baseAnnual: 6000,
        taxTreatment: "after_tax",
        allocationPriority: 0,
        personId: 1,
        contributionAccountId: 5,
        account: ON_THE_POT,
      },
    ];

    const input = makeInput({
      contributionSpecs: specs,
      baseYearContributions: {
        "401k": 24000,
        "403b": 0,
        hsa: 4290,
        ira: 7000,
        brokerage: 6000,
      },
      baseYearEmployerMatch: {
        "401k": 4500,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
    });
    // The rows want more than 25% of pay: an override's 25% from year 0 caps them.
    const year0 = input.asOfDate.getFullYear();
    input.accumulationOverrides = [{ year: year0, contributionRate: 0.25 }];
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(30594142);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 13: asymmetric retirement ages — early retirement at 55", () => {
    const input = makeInput({
      currentAge: 40,
      retirementYear: AS_OF.getFullYear() + 15,
      projectionEndYear: AS_OF.getFullYear() + 50,
      currentSalary: 180000,
      annualExpenses: 80000,
      decumulationAnnualExpenses: 80000,
      startingBalances: {
        preTax: 320000,
        taxFree: 80000,
        afterTax: 150000,
        afterTaxBasis: 80000,
        hsa: 50000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 250000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 50000 },
        ira: { structure: "roth_traditional", traditional: 70000, roth: 30000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 150000,
          basis: 80000,
        },
      },
      socialSecurityAnnual: 24000,
      ssStartAge: 67,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(148543.4);
    expect(metrics.finalYear?.allAccountsBalance).toBe(11507329.88);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 18: portfolio depletion — very low balance, high expenses", () => {
    const input = makeInput({
      currentAge: 65,
      retirementYear: AS_OF.getFullYear() + 0,
      projectionEndYear: AS_OF.getFullYear() + 25,
      currentSalary: 0,
      socialSecurityAnnual: 18000,
      ssStartAge: 67,
      annualExpenses: 80000,
      decumulationAnnualExpenses: 80000,
      startingBalances: {
        preTax: 90000,
        taxFree: 30000,
        afterTax: 10000,
        afterTaxBasis: 5000,
        hsa: 5000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 80000,
          roth: 20000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 5000 },
        ira: { structure: "roth_traditional", traditional: 10000, roth: 10000 },
        brokerage: { structure: "basis_tracking", balance: 10000, basis: 5000 },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // T13: explicit numeric assertions (see fixture 1 comment). $145k
    // against an $80k spend with $18k of Social Security runs out in the
    // second year, year 1 (retired from year 0, nobody paid).
    expect(result.sustainableWithdrawal).toBe(101120);
    expect(result.retirementDepletionYear).toBe(2026);
    expect(metrics.finalYear?.allAccountsBalance).toBe(0);

    expect(metrics).toMatchSnapshot();
  });

  it("fixture 19: brokerage-heavy portfolio — goals tracking", () => {
    const input = makeInput({
      currentAge: 35,
      retirementYear: AS_OF.getFullYear() + 25,
      projectionEndYear: AS_OF.getFullYear() + 55,
      currentSalary: 200000,
      annualExpenses: 90000,
      decumulationAnnualExpenses: 90000,
      startingBalances: {
        preTax: 50000,
        taxFree: 20000,
        afterTax: 500000,
        afterTaxBasis: 350000,
        hsa: 10000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 40000,
          roth: 10000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 10000 },
        ira: { structure: "roth_traditional", traditional: 10000, roth: 10000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 500000,
          basis: 350000,
        },
      },
      accumulationDefaults: makeAccumulationDefaults({
        contributionRate: 0.2,
        accountSplits: {
          "401k": 0.1,
          "403b": 0,
          hsa: 0.05,
          ira: 0.1,
          brokerage: 0.75,
        },
      }),
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(213916.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(36443554.32);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 20: catch-up contributions — age 50, 60–63 super catch-up", () => {
    // Starts at age 49, crosses age 50 and 60 during projection
    const input = makeInput({
      currentAge: 49,
      retirementYear: AS_OF.getFullYear() + 16,
      projectionEndYear: AS_OF.getFullYear() + 41,
      currentSalary: 160000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(137031.28);
    expect(result.retirementDepletionYear).toBeNull();
    expect(metrics.finalYear?.allAccountsBalance).toBe(4974360.04);

    expect(metrics).toMatchSnapshot();
  });

  it("fixture 59: decumulationAnnualExpenses + postRetirementInflationRate", () => {
    const input = makeInput({
      currentAge: 50,
      retirementYear: AS_OF.getFullYear() + 15,
      projectionEndYear: AS_OF.getFullYear() + 45,
      currentSalary: 180000,
      annualExpenses: 72000,
      inflationRate: 0.025,
      postRetirementRaise: 0.04, // Higher post-retirement (healthcare etc.)
      decumulationAnnualExpenses: 85000, // Reset expenses at retirement
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(157827.36);
    expect(metrics.finalYear?.allAccountsBalance).toBe(+0);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 60: traditionalFallbackRate with different accumulation/decumulation expenses", () => {
    const input = makeInput({
      currentAge: 55,
      retirementYear: AS_OF.getFullYear() + 10,
      projectionEndYear: AS_OF.getFullYear() + 35,
      currentSalary: 160000,
      annualExpenses: 60000,
      decumulationAnnualExpenses: 50000, // Lower expenses in retirement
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
          traditionalFallbackRate: 0.15, // Low fallback — person expects low bracket
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(71769.68);
    expect(metrics.finalYear?.allAccountsBalance).toBe(3331791.51);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 61: Two-person household with age gap crossing 65", () => {
    // Person 1 is 63, Person 2 is 58 — Person 1 hits 65 (Medicare) before Person 2
    const input = makeInput({
      currentAge: 63,
      retirementYear: AS_OF.getFullYear() + 2,
      projectionEndYear: AS_OF.getFullYear() + 32,
      birthYear: 1962,
      filingStatus: "MFJ",
      currentSalary: 220000,
      salaryByPerson: { 1: 140000, 2: 80000 },
      perPersonBirthYears: [1962, 1967], // 5-year age gap
      people: [...onePerson(1962), ...onePerson(1967, 2)],
      enableIrmaaAwareness: true,
      enableAcaAwareness: true,
      householdSize: 2,
      socialSecurityAnnual: 50000,
      ssStartAge: 67,
      startingBalances: {
        preTax: 500000,
        taxFree: 200000,
        afterTax: 150000,
        afterTaxBasis: 90000,
        hsa: 35000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 400000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 35000 },
        ira: {
          structure: "roth_traditional",
          traditional: 100000,
          roth: 100000,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 150000,
          basis: 90000,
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
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(75645);
    // v0.11.1 CV1, as fixture 31.
    expect(metrics.finalYear?.allAccountsBalance).toBe(4087386.98);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 62: Negative salaryGrowthRate with multi-person household", () => {
    const input = makeInput({
      currentAge: 50,
      retirementYear: AS_OF.getFullYear() + 15,
      projectionEndYear: AS_OF.getFullYear() + 40,
      currentSalary: 300000,
      salaryGrowthRate: -0.02, // Declining salary (wind-down career)
      salaryByPerson: { 1: 200000, 2: 100000 },
      perPersonSalaryOverrides: [
        { personId: 2, year: 2033, value: 0 }, // Spouse retires early
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(133689.06);
    expect(metrics.finalYear?.allAccountsBalance).toBe(6005999.06);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 63: high-income single earner $250k (single-filer thresholds)", () => {
    // Exercises single-filer code paths at high income: 32% federal bracket,
    // single-filer standard deduction, single SS torpedo thresholds, IRMAA
    // cliffs at the single-filer half-size levels, ACA household-of-1 caps.
    // Complements fixture 2 ($85k single) at the opposite end of the income curve.
    const input = makeInput({
      currentAge: 40,
      retirementYear: AS_OF.getFullYear() + 25,
      projectionEndYear: AS_OF.getFullYear() + 50,
      currentSalary: 250000,
      filingStatus: "Single",
      householdSize: 1,
      enableIrmaaAwareness: true,
      enableAcaAwareness: true,
      startingBalances: {
        preTax: 240000,
        taxFree: 110000,
        afterTax: 80000,
        afterTaxBasis: 60000,
        hsa: 20000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 200000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 20000 },
        ira: { structure: "roth_traditional", traditional: 40000, roth: 60000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 80000,
          basis: 60000,
        },
      },
      annualExpenses: 120000,
      decumulationAnnualExpenses: 120000,
      socialSecurityAnnual: 42000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(285222.17);
    expect(metrics.finalYear?.allAccountsBalance).toBe(30918130.87);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 64: pre-retiree age 60 at the accumulation→decumulation cusp", () => {
    // Exercises the 5-year-to-retirement window with a near-peak portfolio:
    // super catch-up at ages 60-63, return-dominated growth (short horizon),
    // and the transition into decumulation at 65. Complements fixture 20
    // (catch-up at 50) and fixture 4 (already retired at 67).
    const input = makeInput({
      currentAge: 60,
      retirementYear: AS_OF.getFullYear() + 5,
      projectionEndYear: AS_OF.getFullYear() + 30,
      currentSalary: 180000,
      filingStatus: "MFJ",
      birthYear: 1966,
      accumulationDefaults: makeAccumulationDefaults({
        contributionRate: 0.3,
        accountSplits: {
          "401k": 0.4,
          "403b": 0,
          hsa: 0.1,
          ira: 0.15,
          brokerage: 0.35,
        },
      }),
      startingBalances: {
        preTax: 800000,
        taxFree: 150000,
        afterTax: 200000,
        afterTaxBasis: 150000,
        hsa: 50000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 600000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 50000 },
        ira: {
          structure: "roth_traditional",
          traditional: 200000,
          roth: 50000,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 200000,
          basis: 150000,
        },
      },
      annualExpenses: 80000,
      decumulationAnnualExpenses: 80000,
      ssStartAge: 67,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment) — added
    // 2026-08-27, code review (this fixture previously relied on
    // toMatchSnapshot() alone for its financial content).
    expect(result.sustainableWithdrawal).toBe(116041.87);
    expect(metrics.finalYear?.allAccountsBalance).toBe(4690970.47);
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });
});
