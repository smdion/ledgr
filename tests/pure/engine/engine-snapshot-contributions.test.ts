/**
 * Engine regression pins for saving: year 0's contributions so far,
 * contribution specs and employer match, account tracking, Simple mode,
 * the brokerage ramp, salary changes by person, catch-up limits, HSA
 * match and several accounts in one category.
 *
 * Each case records what the code produced when it was written (its `toBe`
 * figures and a metrics snapshot). These are regression pins, not reviewed
 * answers; `engine-snapshot.test.ts` says more. The input and metrics are
 * in `engine-snapshot-helpers.ts`.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import { ON_THE_POT } from "../fixtures/engine-fixtures";
import { AS_OF, extractMetrics, makeInput } from "./engine-snapshot-helpers";

describe("engine snapshot parity", () => {
  it("fixture 36: Year-0 with real YTD contributions (baseYearContributions)", () => {
    const input = makeInput({
      baseYearContributions: {
        "401k": 18000,
        "403b": 0,
        hsa: 3200,
        ira: 5500,
        brokerage: 12000,
      },
      baseYearEmployerMatch: {
        "401k": 4500,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(30499798.59);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 37: routeFromSpecs with ContributionSpec[] (dominant production path)", () => {
    const specs: ContributionSpec[] = [
      {
        category: "401k",
        name: "401k Traditional",
        method: "percent_of_salary",
        value: 0.1,
        salaryFraction: 1.0,
        baseAnnual: 15000,
        taxTreatment: "pre_tax",
        allocationPriority: 0,
        contributionAccountId: 1,
        account: ON_THE_POT,
      },
      {
        category: "401k",
        name: "401k Roth",
        method: "percent_of_salary",
        value: 0.05,
        salaryFraction: 1.0,
        baseAnnual: 7500,
        taxTreatment: "tax_free",
        allocationPriority: 0,
        contributionAccountId: 2,
        account: ON_THE_POT,
      },
      {
        category: "hsa",
        name: "HSA",
        method: "fixed_per_period",
        value: 165.38,
        salaryFraction: 1.0,
        periodsPerYear: 26,
        baseAnnual: 4300,
        taxTreatment: "hsa",
        allocationPriority: 0,
        contributionAccountId: 3,
        account: ON_THE_POT,
      },
      {
        category: "ira",
        name: "Roth IRA",
        method: "fixed_monthly",
        value: 583.33,
        salaryFraction: 1.0,
        baseAnnual: 7000,
        taxTreatment: "tax_free",
        allocationPriority: 0,
        contributionAccountId: 4,
        account: ON_THE_POT,
      },
      {
        category: "brokerage",
        name: "Brokerage",
        method: "fixed_monthly",
        value: 1000,
        salaryFraction: 1.0,
        baseAnnual: 12000,
        taxTreatment: "after_tax",
        allocationPriority: 0,
        contributionAccountId: 5,
        account: ON_THE_POT,
      },
    ];
    const input = makeInput({
      contributionSpecs: specs,
    });
    // The rows want more than 25% of pay: an override's 25% from year 0 caps them.
    const year0 = input.asOfDate.getFullYear();
    input.accumulationOverrides = [{ year: year0, contributionRate: 0.25 }];
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(30456088.29);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 38: routeFromSpecs with salary-fraction specs + employer match", () => {
    const specs: ContributionSpec[] = [
      {
        category: "401k",
        name: "401k",
        method: "percent_of_salary",
        value: 0.16,
        salaryFraction: 0.6,
        baseAnnual: 14400,
        taxTreatment: "pre_tax",
        allocationPriority: 0,
        personId: 1,
        ownerName: "Person A",
        contributionAccountId: 1,
        account: ON_THE_POT,
      },
      {
        category: "401k",
        name: "401k Spouse",
        method: "percent_of_salary",
        value: 0.1,
        salaryFraction: 0.4,
        baseAnnual: 6000,
        taxTreatment: "pre_tax",
        allocationPriority: 0,
        personId: 2,
        ownerName: "Person B",
        contributionAccountId: 2,
        account: ON_THE_POT,
      },
      {
        category: "hsa",
        name: "HSA",
        method: "fixed_per_period",
        value: 165.38,
        salaryFraction: 1.0,
        periodsPerYear: 26,
        baseAnnual: 4300,
        taxTreatment: "hsa",
        allocationPriority: 0,
        contributionAccountId: 3,
        account: ON_THE_POT,
      },
    ];
    const input = makeInput({
      contributionSpecs: specs,
      employerMatchRateByCategory: {
        "401k": 0.05,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(22275149.5);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 39: Individual account tracking through full projection", () => {
    const input = makeInput({
      individualAccounts: [
        {
          name: "Alice 401k Trad",
          category: "401k",
          taxType: "preTax",
          startingBalance: 80000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Alice Trad IRA",
          category: "ira",
          taxType: "preTax",
          startingBalance: 30000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Alice 401k Roth",
          category: "401k",
          taxType: "taxFree",
          startingBalance: 20000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Alice HSA",
          category: "hsa",
          taxType: "hsa",
          startingBalance: 15000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Alice Roth IRA",
          category: "ira",
          taxType: "taxFree",
          startingBalance: 20000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Joint Brokerage",
          category: "brokerage",
          taxType: "afterTax",
          startingBalance: 30000,
          ownerName: "Alice",
          parentCategory: "Portfolio",
        },
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(30046955.72);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 40: Simple mode — collapsed single-balance input (no filing status, no tax features)", () => {
    // Minimal input: no filingStatus, no birthYear, no IRMAA, no ACA
    const input = makeInput({
      currentAge: 40,
      retirementYear: AS_OF.getFullYear() + 25,
      projectionEndYear: AS_OF.getFullYear() + 50,
      currentSalary: 100000,
      annualExpenses: 48000,
      decumulationAnnualExpenses: 48000,
      returnRates: [{ label: "6%", rate: 0.06 }],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(114088.87);
    expect(metrics.finalYear?.allAccountsBalance).toBe(9373838.05);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 44: Brokerage ramp contribution across accumulation years", () => {
    const input = makeInput({
      currentAge: 30,
      retirementYear: AS_OF.getFullYear() + 30,
      projectionEndYear: AS_OF.getFullYear() + 60,
      currentSalary: 120000,
      brokerageContributionRamp: 2000, // +$2k/year ramp to brokerage
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(45257427.2);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 45: perPersonSalaryOverrides with asymmetric salary changes", () => {
    const input = makeInput({
      currentAge: 40,
      retirementYear: AS_OF.getFullYear() + 25,
      projectionEndYear: AS_OF.getFullYear() + 50,
      currentSalary: 250000,
      salaryByPerson: { 1: 150000, 2: 100000 },
      perPersonSalaryOverrides: [
        { personId: 1, year: 2030, value: 200000 },
        { personId: 2, year: 2032, value: 0 }, // Spouse stops working
        { personId: 2, year: 2038, value: 80000 }, // Spouse returns to work
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(171133.3);
    expect(metrics.finalYear?.allAccountsBalance).toBe(27958626.5);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 46: the 60-63 catch-up inside a projection, and its end at 64 (key: limits/LIM04-ENG)", () => {
    const input = makeInput({
      currentAge: 58,
      retirementYear: AS_OF.getFullYear() + 9,
      projectionEndYear: AS_OF.getFullYear() + 32,
      currentSalary: 180000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(68418.46);
    expect(metrics.finalYear?.allAccountsBalance).toBe(633914.65);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 50: HSA with employer match", () => {
    const input = makeInput({
      currentSalary: 120000,
      employerMatchRateByCategory: {
        "401k": 0.03,
        "403b": 0,
        hsa: 0.01,
        ira: 0,
        brokerage: 0,
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(24712715.31);
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 52: 3+ individual accounts with unequal balances in same category", () => {
    const input = makeInput({
      // The 401(k) category holds what its three accounts add up to.
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 165000,
          roth: 20000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 15000 },
        ira: { structure: "roth_traditional", traditional: 30000, roth: 20000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 30000,
          basis: 20000,
        },
      },
      individualAccounts: [
        {
          name: "Company 401k Trad",
          category: "401k",
          taxType: "preTax",
          startingBalance: 120000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Old 401k Trad",
          category: "401k",
          taxType: "preTax",
          startingBalance: 45000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Company 401k Roth",
          category: "401k",
          taxType: "taxFree",
          startingBalance: 20000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Trad IRA",
          category: "ira",
          taxType: "preTax",
          startingBalance: 30000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Roth IRA",
          category: "ira",
          taxType: "taxFree",
          startingBalance: 20000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "HSA",
          category: "hsa",
          taxType: "hsa",
          startingBalance: 15000,
          ownerName: "Alice",
          parentCategory: "Retirement",
        },
        {
          name: "Brokerage",
          category: "brokerage",
          taxType: "afterTax",
          startingBalance: 30000,
          ownerName: "Alice",
          parentCategory: "Portfolio",
        },
      ],
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(193621.62);
    expect(metrics.finalYear?.allAccountsBalance).toBe(33261237.6);
    expect(metrics).toMatchSnapshot();
  });
});
