/**
 * Engine regression pins for qualified charitable distributions (QCDs):
 * a QCD that covers the RMD, one capped below it, the RMD excess
 * reinvested or spent, and the QCD limit's growth.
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
  // QCD + rmdExcessHandling fixtures. All three share the same
  // household shape (per-person RMD tracking via individualAccounts +
  // socialSecurityEntries, required for qcdMaximize to take effect —
  // see qcd.ts's docblock) so the only variable between them is the QCD
  // settings themselves.
  /** Fixture 65's household (one QCD-eligible IRA owner at 75). */
  const qcdHousehold = () =>
    makeInput({
      currentAge: 75,
      people: onePerson(1950),
      retirementYear: AS_OF.getFullYear() - 10,
      projectionEndYear: AS_OF.getFullYear() + 10,
      birthYear: 1950,
      currentSalary: 0,
      annualExpenses: 40000,
      decumulationAnnualExpenses: 40000,
      socialSecurityAnnual: 30000,
      ssStartAge: 70,
      socialSecurityEntries: [
        {
          personId: 1,
          personName: "Alice",
          birthYear: 1950,
          startAge: 70,
          annualAmount: 30000,
        },
      ],
      individualAccounts: [
        {
          name: "Alice 401k",
          category: "401k",
          taxType: "preTax",
          startingBalance: 1200000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice IRA",
          category: "ira",
          taxType: "preTax",
          startingBalance: 800000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice IRA Roth",
          category: "ira",
          taxType: "taxFree",
          startingBalance: 50000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice HSA",
          category: "hsa",
          taxType: "hsa",
          startingBalance: 10000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice Brokerage",
          category: "brokerage",
          taxType: "afterTax",
          startingBalance: 50000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
      ],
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
          traditional: 1200000,
          roth: 0,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 10000 },
        ira: {
          structure: "roth_traditional",
          traditional: 800000,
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
        qcdMaximize: true,
        rmdExcessHandling: "reinvest",
      },
    });

  it("fixture 65: qcdMaximize fully covers a modest RMD (no taxable distribution forced)", () => {
    const input = qcdHousehold();
    const result = calculateProjection(input);
    const decYears = result.projectionByYear.filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation",
    );
    // RMD ($81,300.81 at age 75) is well under the IRA Traditional
    // balance ($800k), and QCD is no longer capped at the RMD amount
    // (a QCD can legally exceed the RMD, up to the annual per-person limit,
    // $111k for 2026 — IRS Notice 2025-67) — so QCD maximizes to the limit
    // itself, still comfortably covering the RMD with room to spare,
    // so no taxable Traditional distribution is forced and there's no
    // leftover excess to reinvest.
    expect(decYears[0]?.rmdAmount).toBe(81300.81);
    expect(decYears[0]?.qcdAmount).toBe(111000);
    expect(decYears[0]?.totalTraditionalWithdrawal).toBe(0);
    expect(decYears[0]?.rmdExcessAmount).toBe(0);
    const metrics = extractMetrics(result);
    // The QCD debit lands on the IRA's part, so the withdrawal fan-out sees
    // the post-QCD capacity; the QCD, maximized to the cap, leaves the
    // account each year rather than compounding.
    expect(metrics.finalYear?.allAccountsBalance).toBe(2315744.75);
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("the QCD limit grows with inflation from its tax year", () => {
    // Not a snapshot: a projection with tax years threaded (as production
    // always does) grows the per-person limit like the standard deduction.
    const base = qcdHousehold();
    const input = {
      ...base,
      decumulationDefaults: {
        ...base.decumulationDefaults,
        distributionTaxRates: {
          ...base.decumulationDefaults.distributionTaxRates,
          taxDataYear: 2026,
        },
      },
    };
    const decYears = calculateProjection(input).projectionByYear.filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation",
    );
    for (const y of decYears.slice(0, 4)) {
      const limit =
        111000 * Math.pow(1 + input.inflationRate, Math.max(0, y.year - 2026));
      expect(y.qcdAmount, String(y.year)).toBeCloseTo(limit, 1);
    }
  });

  it("fixture 66: qcdMaximize capped below a large RMD — remainder still forces a taxable distribution + reinvested excess", () => {
    const input = makeInput({
      currentAge: 75,
      people: onePerson(1950),
      retirementYear: AS_OF.getFullYear() - 10,
      projectionEndYear: AS_OF.getFullYear() + 3,
      birthYear: 1950,
      currentSalary: 0,
      annualExpenses: 40000,
      decumulationAnnualExpenses: 40000,
      socialSecurityAnnual: 30000,
      ssStartAge: 70,
      socialSecurityEntries: [
        {
          personId: 1,
          personName: "Alice",
          birthYear: 1950,
          startAge: 70,
          annualAmount: 30000,
        },
      ],
      individualAccounts: [
        {
          name: "Alice 401k",
          category: "401k",
          taxType: "preTax",
          startingBalance: 3200000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice IRA",
          category: "ira",
          taxType: "preTax",
          startingBalance: 2800000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice Brokerage",
          category: "brokerage",
          taxType: "afterTax",
          startingBalance: 50000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
      ],
      startingBalances: {
        preTax: 6000000,
        taxFree: 0,
        afterTax: 50000,
        afterTaxBasis: 30000,
        hsa: 0,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 3200000,
          roth: 0,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 0 },
        ira: {
          structure: "roth_traditional",
          traditional: 2800000,
          roth: 0,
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
        qcdMaximize: true,
        rmdExcessHandling: "reinvest",
      },
    });
    const result = calculateProjection(input);
    const decYears = result.projectionByYear.filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation",
    );
    // RMD ($243,902.44 at age 75) exceeds the per-person QCD limit ($111k
    // for 2026, from the tax data) — QCD caps at exactly $111,000, and
    // enforceRmd still forces the remaining $132,902.44 through as a real
    // taxable Traditional distribution.
    expect(decYears[0]?.rmdAmount).toBe(243902.44);
    expect(decYears[0]?.qcdAmount).toBe(111000);
    expect(decYears[0]?.totalTraditionalWithdrawal).toBe(132902.44);
    const metrics = extractMetrics(result);
    // Same fix as fixture 65. Lower
    // than before the QCD-cap fix (was 6893089.39) — the extra $10k/yr
    // QCD (cap raised 105k->115k) leaves the account as charity instead
    // of compounding.
    expect(metrics.finalYear?.allAccountsBalance).toBe(7065386.78);
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 67: same as fixture 66 but rmdExcessHandling='spend' — lower end balance, by design", () => {
    const input = makeInput({
      currentAge: 75,
      people: onePerson(1950),
      retirementYear: AS_OF.getFullYear() - 10,
      projectionEndYear: AS_OF.getFullYear() + 3,
      birthYear: 1950,
      currentSalary: 0,
      annualExpenses: 40000,
      decumulationAnnualExpenses: 40000,
      socialSecurityAnnual: 30000,
      ssStartAge: 70,
      socialSecurityEntries: [
        {
          personId: 1,
          personName: "Alice",
          birthYear: 1950,
          startAge: 70,
          annualAmount: 30000,
        },
      ],
      individualAccounts: [
        {
          name: "Alice 401k",
          category: "401k",
          taxType: "preTax",
          startingBalance: 3200000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice IRA",
          category: "ira",
          taxType: "preTax",
          startingBalance: 2800000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice Brokerage",
          category: "brokerage",
          taxType: "afterTax",
          startingBalance: 50000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
      ],
      startingBalances: {
        preTax: 6000000,
        taxFree: 0,
        afterTax: 50000,
        afterTaxBasis: 30000,
        hsa: 0,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 3200000,
          roth: 0,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 0 },
        ira: {
          structure: "roth_traditional",
          traditional: 2800000,
          roth: 0,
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
        qcdMaximize: true,
        rmdExcessHandling: "spend",
      },
    });
    const result = calculateProjection(input);
    const decYears = result.projectionByYear.filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation",
    );
    // Same RMD/QCD/excess amounts as fixture 66 — only the DESTINATION of
    // the excess differs (spent, not reinvested), so end balance is lower.
    expect(decYears[0]?.rmdAmount).toBe(243902.44);
    expect(decYears[0]?.qcdAmount).toBe(111000);
    expect(decYears[0]?.rmdExcessAmount).toBe(87572.52);
    const metrics = extractMetrics(result);
    // Same fix as fixture 65. Unchanged
    // from before the QCD-cap fix -- with rmdExcessHandling="spend", the
    // extra $10k/yr QCD (cap raised 105k->115k) reduces what's left to
    // spend as "excess" by the same amount, so the portfolio's own
    // trajectory nets out the same either way.
    expect(metrics.finalYear?.allAccountsBalance).toBe(6587825.01);
    expect(metrics.finalYear?.allAccountsBalance).toBeLessThan(6877392.31); // vs. fixture 66's "reinvest"
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });
});
