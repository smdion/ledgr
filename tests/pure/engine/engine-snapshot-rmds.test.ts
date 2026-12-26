/**
 * Engine regression pins for required minimum distributions: the start
 * age by birth year, an RMD above the routing's choice, RMDs with Roth
 * conversions, and RMD smoothing.
 *
 * Each case records what the code produced when it was written (its `toBe`
 * figures and a metrics snapshot). These are regression pins, not reviewed
 * answers; `engine-snapshot.test.ts` says more. The input and metrics are
 * in `engine-snapshot-helpers.ts`.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { shippedTaxTables } from "../../helpers/tax-data";
import { expectFirstRmdAndClaimYears } from "../fixtures/retirement-milestones";
import { AS_OF, extractMetrics, makeInput } from "./engine-snapshot-helpers";

describe("engine snapshot parity", () => {
  it("fixture 14: RMDs — birth year 1955 (RMD start age 73)", () => {
    // Person born 1955, currently age 68 (year 2023), RMDs kick in at 73 = year 2028
    const input = makeInput({
      currentAge: 68,
      retirementYear: AS_OF.getFullYear() - 3,
      projectionEndYear: AS_OF.getFullYear() + 22,
      birthYear: 1955,
      currentSalary: 0,
      socialSecurityAnnual: 36000,
      ssStartAge: 67,
      startingBalances: {
        preTax: 800000,
        taxFree: 100000,
        afterTax: 50000,
        afterTaxBasis: 30000,
        hsa: 20000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 700000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 20000 },
        ira: { structure: "roth_traditional", traditional: 100000, roth: 0 },
        brokerage: {
          structure: "basis_tracking",
          balance: 50000,
          basis: 30000,
        },
      },
      annualExpenses: 60000,
      decumulationAnnualExpenses: 60000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(39400);
    expect(result.retirementDepletionYear).toBeNull();
    expect(metrics.finalYear?.allAccountsBalance).toBe(1781257.17);

    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 15: RMDs — birth year 1965 (RMD start age 75)", () => {
    // Person born 1965, currently age 60 (year 2025), RMDs kick in at 75 = year 2040
    const input = makeInput({
      currentAge: 60,
      retirementYear: AS_OF.getFullYear() + 2,
      projectionEndYear: AS_OF.getFullYear() + 30,
      birthYear: 1965,
      currentSalary: 0,
      socialSecurityAnnual: 30000,
      ssStartAge: 67,
      startingBalances: {
        preTax: 600000,
        taxFree: 80000,
        afterTax: 40000,
        afterTaxBasis: 25000,
        hsa: 15000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 550000,
          roth: 50000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 15000 },
        ira: { structure: "roth_traditional", traditional: 50000, roth: 30000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 40000,
          basis: 25000,
        },
      },
      annualExpenses: 55000,
      decumulationAnnualExpenses: 55000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // T13: explicit numeric assertions (see fixture 1 comment). This
    // fixture ran out at 87 until Social Security got its COLA (v0.9.5):
    // the benefit keeping pace with spending now carries it through.
    expect(result.sustainableWithdrawal).toBe(74082.52);
    expect(result.retirementDepletionYear).toBeNull();
    expect(result.retirementDepletionAge).toBeNull();
    expect(metrics.finalYear?.allAccountsBalance).toBeGreaterThan(0);

    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 16: RMD forces withdrawal above bracket-filling preference", () => {
    // Large traditional balance + bracket_filling mode → RMD overrides routing
    const input = makeInput({
      currentAge: 70,
      retirementYear: AS_OF.getFullYear() - 5,
      projectionEndYear: AS_OF.getFullYear() + 20,
      birthYear: 1955,
      currentSalary: 0,
      socialSecurityAnnual: 36000,
      ssStartAge: 67,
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
        preTax: 1200000,
        taxFree: 100000,
        afterTax: 30000,
        afterTaxBasis: 20000,
        hsa: 10000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 1100000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 10000 },
        ira: { structure: "roth_traditional", traditional: 100000, roth: 0 },
        brokerage: {
          structure: "basis_tracking",
          balance: 30000,
          basis: 20000,
        },
      },
      annualExpenses: 50000,
      decumulationAnnualExpenses: 50000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(26579.48);
    expect(result.retirementDepletionYear).toBeNull();
    expect(metrics.finalYear?.allAccountsBalance).toBe(3570432.44);

    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 17: RMD + Roth conversion targeting", () => {
    // RMD year with a decumulation override setting rothConversionTarget
    const input = makeInput({
      currentAge: 70,
      retirementYear: AS_OF.getFullYear() - 5,
      projectionEndYear: AS_OF.getFullYear() + 20,
      birthYear: 1955,
      currentSalary: 0,
      socialSecurityAnnual: 30000,
      ssStartAge: 67,
      decumulationOverrides: [
        {
          year: 2025,
          rothConversionTarget: 0.22,
          notes: "Convert up to 22% bracket",
        },
      ],
      startingBalances: {
        preTax: 900000,
        taxFree: 100000,
        afterTax: 40000,
        afterTaxBasis: 25000,
        hsa: 20000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 800000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 20000 },
        ira: { structure: "roth_traditional", traditional: 100000, roth: 0 },
        brokerage: {
          structure: "basis_tracking",
          balance: 40000,
          basis: 25000,
        },
      },
      annualExpenses: 55000,
      decumulationAnnualExpenses: 55000,
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);

    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(39243.6);
    expect(result.retirementDepletionYear).toBeNull();
    expect(metrics.finalYear?.allAccountsBalance).toBe(2011054.11);

    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 31: RMDs and IRMAA-capped Roth conversions over 23 years (key: ret/RET10-12)", () => {
    const input = makeInput({
      currentAge: 72,
      retirementYear: AS_OF.getFullYear() - 7,
      projectionEndYear: AS_OF.getFullYear() + 23,
      birthYear: 1953,
      filingStatus: "MFJ",
      currentSalary: 0,
      enableIrmaaAwareness: true,
      socialSecurityAnnual: 42000,
      ssStartAge: 70,
      annualExpenses: 70000,
      decumulationAnnualExpenses: 70000,
      startingBalances: {
        preTax: 1100000,
        taxFree: 150000,
        afterTax: 200000,
        afterTaxBasis: 120000,
        hsa: 40000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 900000,
          roth: 100000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 40000 },
        ira: {
          structure: "roth_traditional",
          traditional: 200000,
          roth: 50000,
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
          enableRothConversions: true,
          rothConversionTarget: 0.22,
          taxBrackets: [
            { threshold: 0, baseWithholding: 0, rate: 0.1 },
            { threshold: 23200, baseWithholding: 2320, rate: 0.12 },
            { threshold: 94300, baseWithholding: 10852, rate: 0.22 },
            { threshold: 201050, baseWithholding: 34337, rate: 0.24 },
          ],
          grossUpForTaxes: true,
          taxMultiplier: 1.0,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(28000);
    // rmd-enforcement.ts's rounding-
    // residual fallback no longer force-feeds a genuine capacity shortfall
    // past an account's real remaining room.
    // No `taxDataYear` here, so no table grows (one rule for every table,
    // v0.9.0) -- IRMAA alone used to grow from a built-in 2026. This
    // fixture's conversions are IRMAA-cliff-aware, so that moved the final
    // balance. Growth itself is covered in bracket-growth.test.ts.
    // v0.9.2: the shipped 2026 IRMAA table was corrected to CMS's (it held
    // 2024 thresholds and estimated surcharges) — cliffs moved up, surcharges
    // too.
    // v0.11.1 CV1: a brokerage short of the conversion tax shrinks the
    // conversion instead of skipping it. Each conversion's tax includes the
    // tax on the gains its own brokerage sale realizes, and the IRMAA cap
    // and the year's MAGI count those gains.
    expect(metrics.finalYear?.allAccountsBalance).toBe(4144339.19);
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 43: high income, RMDs and IRMAA-capped Roth conversions with Social Security and LTCG over 22 years (key: ret/RET10-12)", () => {
    const input = makeInput({
      currentAge: 73,
      retirementYear: AS_OF.getFullYear() - 8,
      projectionEndYear: AS_OF.getFullYear() + 22,
      birthYear: 1952,
      filingStatus: "MFJ",
      currentSalary: 0,
      enableIrmaaAwareness: true,
      socialSecurityAnnual: 48000,
      ssStartAge: 70,
      annualExpenses: 120000,
      decumulationAnnualExpenses: 120000,
      startingBalances: {
        preTax: 2300000,
        taxFree: 500000,
        afterTax: 800000,
        afterTaxBasis: 400000,
        hsa: 80000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 1800000,
          roth: 200000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 80000 },
        ira: {
          structure: "roth_traditional",
          traditional: 500000,
          roth: 300000,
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
          traditionalFallbackRate: 0.24,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
          enableRothConversions: true,
          rothConversionTarget: 0.22,
          rothBracketTarget: 0.22,
          taxBrackets: [
            { threshold: 0, baseWithholding: 0, rate: 0.1 },
            { threshold: 23200, baseWithholding: 2320, rate: 0.12 },
            { threshold: 94300, baseWithholding: 10852, rate: 0.22 },
            { threshold: 201050, baseWithholding: 34337, rate: 0.24 },
            { threshold: 383900, baseWithholding: 78221, rate: 0.32 },
            { threshold: 487450, baseWithholding: 111357, rate: 0.35 },
            { threshold: 731200, baseWithholding: 196670, rate: 0.37 },
          ],
          grossUpForTaxes: true,
          taxMultiplier: 1.0,
        },
      },
    });
    const result = calculateProjection(input);
    const metrics = extractMetrics(result);
    // T13: explicit numeric assertions (see fixture 1 comment).
    expect(result.sustainableWithdrawal).toBe(88593.85);
    expect(metrics.finalYear?.allAccountsBalance).toBe(10099639.44);
    expectFirstRmdAndClaimYears(result, input); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  // RMD smoothing fixtures. Both share one household shape (a single
  // large pre-tax balance, well past the point where the projected future
  // RMD would exceed spending need — same scale as rmd-smoothing.test.ts's
  // "produces a positive target" case) so the only variable is
  // rmdSmoothingEnabled itself. Neither sets enableRothConversions,
  // proving smoothing is a fully self-contained activation path (see
  // rmd-handling.tsx's docblock).
  const r47HouseholdInput = (rmdSmoothingEnabled: boolean) =>
    makeInput({
      currentAge: 65,
      retirementYear: AS_OF.getFullYear() + 0,
      projectionEndYear: AS_OF.getFullYear() + 15,
      birthYear: 1960,
      currentSalary: 0,
      annualExpenses: 90000,
      decumulationAnnualExpenses: 90000,
      socialSecurityAnnual: 24000,
      ssStartAge: 67,
      socialSecurityEntries: [
        {
          personId: 1,
          personName: "Alice",
          birthYear: 1960,
          startAge: 67,
          annualAmount: 24000,
        },
      ],
      individualAccounts: [
        {
          name: "Alice 401k",
          category: "401k",
          taxType: "preTax",
          startingBalance: 1500000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice IRA",
          category: "ira",
          taxType: "preTax",
          startingBalance: 1000000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
        {
          name: "Alice Brokerage",
          category: "brokerage",
          taxType: "afterTax",
          startingBalance: 300000,
          ownerName: "Alice",
          ownerPersonId: 1,
        },
      ],
      startingBalances: {
        preTax: 2500000,
        taxFree: 0,
        afterTax: 300000,
        afterTaxBasis: 200000,
        hsa: 0,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 1500000,
          roth: 0,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 0 },
        ira: {
          structure: "roth_traditional",
          traditional: 1000000,
          roth: 0,
        },
        brokerage: {
          structure: "basis_tracking",
          balance: 300000,
          basis: 200000,
        },
      },
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        // Traditional-first (not brokerage-first, unlike most other
        // fixtures in this file) -- deliberately so this household draws
        // down Traditional from year one, matching the "actively drawing
        // down Traditional pre-RMD" population the smoothing feature targets, and so the
        // brokerage balance survives to fund conversion tax costs instead
        // of being exhausted covering ordinary spending first.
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
          taxBrackets: [
            { threshold: 0, baseWithholding: 0, rate: 0.1 },
            { threshold: 23200, baseWithholding: 2320, rate: 0.12 },
            { threshold: 94300, baseWithholding: 10852, rate: 0.22 },
            { threshold: 201050, baseWithholding: 34337, rate: 0.24 },
            { threshold: 383900, baseWithholding: 78221, rate: 0.32 },
            { threshold: 693750, baseWithholding: 175136, rate: 0.37 },
          ],
        },
        rmdSmoothingEnabled,
        rmdSmoothingMaxBracketTarget: 0.32,
      },
    });

  it("fixture 68: rmdSmoothingEnabled converts pre-RMD without enableRothConversions set (self-contained toggle)", () => {
    const result = calculateProjection(r47HouseholdInput(true));
    const decYears = result.projectionByYear.filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation",
    );
    // Pre-RMD years (birthYear 1960 -> RMD starts at 75, SECURE 2.0) should
    // show real conversions even though
    // enableRothConversions was never set -- rmdSmoothingEnabled alone is
    // sufficient, same self-contained pattern as the QCD fixtures' qcdMaximize/
    // rmdExcessHandling.
    const preRmdYears = decYears.filter((y) => y.age < 75);
    expect(preRmdYears.length).toBeGreaterThan(0);
    expect(preRmdYears.some((y) => (y.rothConversionAmount ?? 0) > 0)).toBe(
      true,
    );
    const metrics = extractMetrics(result);
    expectFirstRmdAndClaimYears(result, r47HouseholdInput(true)); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });

  it("fixture 69: same household with rmdSmoothingEnabled=false — no pre-RMD conversions, and a measurably LARGER RMD at age 75 than fixture 68", () => {
    const smoothedResult = calculateProjection(r47HouseholdInput(true));
    const unsmoothedResult = calculateProjection(r47HouseholdInput(false));
    const smoothedDecYears = smoothedResult.projectionByYear.filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation",
    );
    const unsmoothedDecYears = unsmoothedResult.projectionByYear.filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation",
    );
    // Control: no conversions at all pre-RMD without the toggle.
    const unsmoothedPreRmdYears = unsmoothedDecYears.filter((y) => y.age < 75);
    expect(
      unsmoothedPreRmdYears.every((y) => (y.rothConversionAmount ?? 0) === 0),
    ).toBe(true);
    // The claim this test proves: shrinking the pre-RMD Traditional
    // balance via smoothing produces a measurably SMALLER forced RMD at
    // age 75 than the same household that never smoothed.
    const smoothedRmdAt75 = smoothedDecYears.find(
      (y) => y.age === 75,
    )?.rmdAmount;
    const unsmoothedRmdAt75 = unsmoothedDecYears.find(
      (y) => y.age === 75,
    )?.rmdAmount;
    expect(smoothedRmdAt75).toBeGreaterThan(0);
    expect(unsmoothedRmdAt75).toBeGreaterThan(0);
    expect(smoothedRmdAt75!).toBeLessThan(unsmoothedRmdAt75!);
    const metrics = extractMetrics(unsmoothedResult);
    expectFirstRmdAndClaimYears(unsmoothedResult, r47HouseholdInput(false)); // pins current behavior
    expect(metrics).toMatchSnapshot();
  });
});
