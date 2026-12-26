/**
 * The bracket-filling routing mode: Traditional up to the target bracket,
 * then the rest by cost. The last block runs a whole year for a Roth 401(k)
 * reached through Rule of 55, priced at its taxed-growth share.
 */
import { describe, it, expect } from "vitest";
import { routeWithdrawalsBracketFilling } from "@/lib/pure/engine/withdrawal-routing/bracket-filling";
import {
  makeDecumulationConfig,
  makeAccountBalances,
  TEST_BRACKETS,
} from "../fixtures/engine-fixtures";
import type { AccountBalances } from "@/lib/pure/accounts/account-balances.types";
import { shippedTaxTables } from "../../helpers/tax-data";
import { acct, household } from "../fixtures/two-person-household";
import { runOneYear } from "../../fixtures/answer-key";
import { noHeldRanking } from "../fixtures/no-held-ledger";
import { noteTexts } from "../../helpers/note-texts";
import { slotFor } from "./withdrawal-routing-helpers";

/** The no-accounts ranking with every Roth dollar, `basis_first` or
 *  `pro_rata`, priced as unqualified growth. */
function allGrowthRanking(balances: AccountBalances, brokerageBasisRatio = 0) {
  const ranking = noHeldRanking(balances, 2030, brokerageBasisRatio);
  return {
    ...ranking,
    rothBasisAvailable: 0,
    rothProRata: { ...ranking.rothProRata, basis: 0, qualifiedBalance: 0 },
  };
}

// ---------------------------------------------------------------------------
// Bracket Filling
// ---------------------------------------------------------------------------

describe("routeWithdrawalsBracketFilling", () => {
  it("falls back to waterfall when no brackets provided", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances();
    const result = routeWithdrawalsBracketFilling(50000, config, balances, {
      taxBrackets: undefined,
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12,
      taxableSS: 0,
      ranking: noHeldRanking(balances, 2030),
    });
    // Should produce valid slots (waterfall fallback)
    expect(result.slots.length).toBeGreaterThan(0);
    expect(result.bracketRoom).toBeUndefined();
  });

  it("falls back to waterfall when no rothBracketTarget", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances();
    const result = routeWithdrawalsBracketFilling(50000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: undefined,
      taxableSS: 0,
    });
    expect(result.bracketRoom).toBeUndefined();
  });

  it("caps traditional withdrawals at bracket target", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 500000,
      taxFree: 300000,
      afterTax: 200000,
      afterTaxBasis: 100000,
    });
    const result = routeWithdrawalsBracketFilling(100000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12,
      taxableSS: 5000,
    });
    expect(result.bracketRoom).toBeDefined();
    // Traditional cap should be bracket threshold minus taxable SS
    const totalTrad = result.slots.reduce(
      (s, sl) => s + sl.traditionalWithdrawal,
      0,
    );
    expect(totalTrad).toBeLessThanOrEqual(
      result.bracketRoom!.traditionalCap + 1,
    ); // +1 for rounding
  });

  it("with Roth, brokerage and HSA empty, Traditional pays the rest above the bracket target", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 2_000_000,
      taxFree: 0,
      afterTax: 0,
      afterTaxBasis: 0,
      hsa: 0,
    });
    const result = routeWithdrawalsBracketFilling(150000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12,
      taxableSS: 0,
    });
    const totalTrad = result.slots.reduce(
      (s, sl) => s + sl.traditionalWithdrawal,
      0,
    );
    expect(result.bracketRoom!.traditionalCap).toBeLessThan(150000);
    expect(totalTrad).toBeCloseTo(150000, 2);
    expect(result.unmetNeed).toBeUndefined();
    // The bracket target didn't cap it in the end.
    expect(result.slots.some((sl) => sl.cappedByTaxType)).toBe(false);
  });

  it("fills Roth after traditional cap is reached", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 500000,
      taxFree: 300000,
    });
    const result = routeWithdrawalsBracketFilling(200000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12,
      taxableSS: 0,
    });
    const totalRoth = result.slots.reduce((s, sl) => s + sl.rothWithdrawal, 0);
    expect(totalRoth).toBeGreaterThan(0);
  });

  it("uses brokerage as phase 3 overflow", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 10000,
      taxFree: 10000,
      afterTax: 200000,
      afterTaxBasis: 100000,
    });
    const result = routeWithdrawalsBracketFilling(100000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12,
      taxableSS: 0,
    });
    const sBrok = slotFor(result.slots, "brokerage")!;
    expect(sBrok.withdrawal).toBeGreaterThan(0);
  });

  it("uses HSA as last resort (phase 4)", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 5000,
      taxFree: 5000,
      hsa: 50000,
      afterTax: 5000,
      afterTaxBasis: 2500,
    });
    const result = routeWithdrawalsBracketFilling(60000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12,
      taxableSS: 0,
    });
    const sHsa = slotFor(result.slots, "hsa")!;
    expect(sHsa.withdrawal).toBeGreaterThan(0);
  });

  it("adjusts traditional cap for taxable SS", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({ preTax: 500000 });
    const noSS = routeWithdrawalsBracketFilling(50000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.22,
      taxableSS: 0,
    });
    const withSS = routeWithdrawalsBracketFilling(50000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.22,
      taxableSS: 20000,
    });
    // More SS means less traditional cap room
    expect(withSS.bracketRoom!.traditionalCap).toBeLessThan(
      noSS.bracketRoom!.traditionalCap,
    );
  });

  it("returns an unmet need as a number, with no sentence about it", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 1000,
      taxFree: 1000,
      hsa: 1000,
      afterTax: 1000,
      afterTaxBasis: 500,
    });
    const result = routeWithdrawalsBracketFilling(100000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12,
      taxableSS: 0,
    });
    expect(result.unmetNeed).toBeGreaterThan(0);
    expect(noteTexts(result.warnings).some((w) => w.includes("unmet"))).toBe(
      false,
    );
  });

  // -------------------------------------------------------------------------
  // Phase 1 respects config.withdrawalOrder instead of
  // a hardcoded 401k -> 403b -> ira declaration order.
  // -------------------------------------------------------------------------

  it("draws Traditional in the household's own configured order (IRA before 401k), not the hardcoded declaration order", () => {
    // Distinct 401k/IRA balances so which one gets drawn first is
    // unambiguous, and a bracket cap small enough that Phase 1 stops
    // partway through -- if IRA is really drawn FIRST, IRA gets fully
    // capped-out by the small cap and 401k gets $0; if the OLD hardcoded
    // order were still in effect, 401k would get drawn instead.
    const balances = makeAccountBalances({ preTax: 0 });
    balances["401k"] = {
      structure: "roth_traditional",
      traditional: 200000,
      roth: 0,
    };
    balances.ira = {
      structure: "roth_traditional",
      traditional: 200000,
      roth: 0,
    };

    const configDefault = makeDecumulationConfig({
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const configReordered = makeDecumulationConfig({
      withdrawalOrder: ["ira", "403b", "401k", "brokerage", "hsa"],
    });
    const bracketInfo = {
      taxBrackets: TEST_BRACKETS,
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12, // caps traditional well below either account's balance
      taxableSS: 0,
      ranking: noHeldRanking(balances, 2030),
    };

    const defaultResult = routeWithdrawalsBracketFilling(
      20000,
      configDefault,
      balances,
      bracketInfo,
    );
    const reorderedResult = routeWithdrawalsBracketFilling(
      20000,
      configReordered,
      balances,
      bracketInfo,
    );

    const default401k = slotFor(
      defaultResult.slots,
      "401k",
    )!.traditionalWithdrawal;
    const defaultIra = slotFor(
      defaultResult.slots,
      "ira",
    )!.traditionalWithdrawal;
    const reordered401k = slotFor(
      reorderedResult.slots,
      "401k",
    )!.traditionalWithdrawal;
    const reorderedIra = slotFor(
      reorderedResult.slots,
      "ira",
    )!.traditionalWithdrawal;

    // Default order: 401k fully absorbs the cap, IRA untouched.
    expect(default401k).toBeGreaterThan(0);
    expect(defaultIra).toBe(0);
    // Reordered: IRA absorbs the cap instead, 401k untouched -- the
    // household's own configured order took effect.
    expect(reorderedIra).toBeGreaterThan(0);
    expect(reordered401k).toBe(0);
    // Same total traditional cap consumed either way -- only WHICH
    // account supplied it changed.
    expect(default401k + defaultIra).toBeCloseTo(
      reordered401k + reorderedIra,
      2,
    );
  });

  it("regression guard: reverting to categoriesWithTaxPreference() would make the reordered case draw from 401k anyway", () => {
    // Same setup as above, but asserting the specific behavior the OLD
    // (buggy) code produced, so this test file would fail loudly if
    // Phase 1's ordering source were ever reverted.
    const balances = makeAccountBalances({ preTax: 0 });
    balances["401k"] = {
      structure: "roth_traditional",
      traditional: 200000,
      roth: 0,
    };
    balances.ira = {
      structure: "roth_traditional",
      traditional: 200000,
      roth: 0,
    };
    const configReordered = makeDecumulationConfig({
      withdrawalOrder: ["ira", "403b", "401k", "brokerage", "hsa"],
    });
    const result = routeWithdrawalsBracketFilling(
      20000,
      configReordered,
      balances,
      {
        taxBrackets: TEST_BRACKETS,
        ltcgBrackets: shippedTaxTables().ltcgBrackets,
        rothBracketTarget: 0.12,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
    );
    // The FIX makes IRA (first in the reordered config) absorb the cap.
    // If Phase 1 ever silently reverts to the hardcoded 401k-first order,
    // this assertion (IRA > 0, 401k === 0) is what would flip and fail.
    expect(slotFor(result.slots, "ira")!.traditionalWithdrawal).toBeGreaterThan(
      0,
    );
    expect(slotFor(result.slots, "401k")!.traditionalWithdrawal).toBe(0);
  });

  it("drawRothTierCapped (Phase 2's Roth tier) respects the same reordered account priority as Phase 1's Traditional tier", () => {
    // Same household reordering IRA before 401k, but now with enough Roth
    // balance in both that Phase 2's Roth tier (not Phase 1's Traditional
    // fill) has to pick which one to draw first -- proving both loops
    // share one ordering source, not just Phase 1.
    const balances = makeAccountBalances({ preTax: 0, taxFree: 0 });
    balances["401k"] = {
      structure: "roth_traditional",
      traditional: 0,
      roth: 200000,
    };
    balances.ira = {
      structure: "roth_traditional",
      traditional: 0,
      roth: 200000,
    };
    const configReordered = makeDecumulationConfig({
      withdrawalOrder: ["ira", "403b", "401k", "brokerage", "hsa"],
    });
    const result = routeWithdrawalsBracketFilling(
      20000,
      configReordered,
      balances,
      {
        taxBrackets: TEST_BRACKETS,
        ltcgBrackets: shippedTaxTables().ltcgBrackets,
        rothBracketTarget: 0.12,
        taxableSS: 0,
        filingStatus: "MFJ",
        ranking: noHeldRanking(balances, 2030),
      },
    );
    // No Traditional or 0%-LTCG-brokerage capacity at all -- the full
    // $20k must come from Roth growth, and IRA (first in the reordered
    // config) should supply it, not 401k.
    expect(slotFor(result.slots, "ira")!.rothWithdrawal).toBeGreaterThan(0);
    expect(slotFor(result.slots, "401k")!.rothWithdrawal).toBe(0);
  });

  // -------------------------------------------------------------------------
  // Cost-aware post-Traditional-cap ranking
  // -------------------------------------------------------------------------

  it("draws from brokerage sitting in the 0% LTCG zone instead of Roth growth, when filingStatus is provided and Roth has no basis left", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 10000,
      taxFree: 0,
      afterTax: 100000,
      afterTaxBasis: 50000,
    });
    // A basis_first Roth (an IRA), so its draw is Roth growth.
    balances.ira = {
      structure: "roth_traditional",
      traditional: 0,
      roth: 100000,
    };
    const result = routeWithdrawalsBracketFilling(60000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12,
      taxableSS: 0,
      filingStatus: "MFJ",
      ranking: allGrowthRanking(balances, 0.5), // force any Roth draw to be growth
    });
    const brokSlot = slotFor(result.slots, "brokerage")!;
    // 0%-LTCG brokerage room comfortably covers the remaining need here --
    // the cost-aware ranking should prefer it over taxable Roth growth.
    expect(brokSlot.withdrawal).toBeGreaterThan(0);
    expect(slotFor(result.slots, "ira")!.rothWithdrawal).toBe(0);
  });

  it("draws a pro_rata Roth 401(k) at its taxable share before Roth IRA growth", () => {
    // 40% of a Roth 401(k) dollar is taxed growth (4.8% in the 12% bracket);
    // every Roth IRA dollar is growth (12%).
    const balances = makeAccountBalances({
      preTax: 0,
      taxFree: 0,
      afterTax: 0,
      afterTaxBasis: 0,
      hsa: 0,
    });
    balances["401k"] = {
      structure: "roth_traditional",
      traditional: 0,
      roth: 100000,
    };
    balances.ira = {
      structure: "roth_traditional",
      traditional: 0,
      roth: 100000,
    };
    const result = routeWithdrawalsBracketFilling(
      10000,
      makeDecumulationConfig(),
      balances,
      {
        taxBrackets: TEST_BRACKETS,
        ltcgBrackets: shippedTaxTables().ltcgBrackets,
        rothBracketTarget: 0.12,
        taxableSS: 50000,
        filingStatus: "MFJ",
        ranking: {
          ...noHeldRanking(balances, 2030),
          rothBasisAvailable: 0,
          rothProRata: { balance: 100000, basis: 60000, qualifiedBalance: 0 },
        },
      },
    );
    expect(slotFor(result.slots, "401k")!.rothWithdrawal).toBe(10000);
    expect(slotFor(result.slots, "ira")!.rothWithdrawal).toBe(0);
    expect(result.tierBreakdown).toEqual([
      { source: "roth", costRate: expect.closeTo(0.048, 9), amount: 10000 },
    ]);
  });

  it("draws brokerage instead of Roth once real ordinary income is high enough that Roth's REAL bracket rate exceeds LTCG (advisor review, 2026-08-29)", () => {
    // Before the fix, Roth growth was priced off `rothBracketTarget`
    // (here 0.1, "next bracket up is 12%") regardless of the household's
    // REAL income level -- so a household with $700k of taxable SS still
    // looked like it only owed 12% on Roth growth, wrongly cheaper than
    // 20% LTCG. Roth growth is now priced off the household's actual
    // ordinaryIncomeFloor, which at this income sits in TEST_BRACKETS'
    // 35% bracket -- genuinely far more expensive than 20% LTCG, so
    // brokerage must be drawn instead.
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 10000,
      taxFree: 100000,
      afterTax: 100000,
      afterTaxBasis: 0, // all gains -- worst case for brokerage's cost
    });
    const result = routeWithdrawalsBracketFilling(60000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.1, // no longer read for Roth-growth pricing
      taxableSS: 700000, // real ordinary income lands in the 35% bracket
      filingStatus: "MFJ",
      ranking: allGrowthRanking(balances),
      magiBeforeThisDraw: 0, // keep NIIT out of it
    });
    const rothSlot =
      slotFor(result.slots, "401k") ?? slotFor(result.slots, "ira");
    const brokSlot = slotFor(result.slots, "brokerage")!;
    expect(brokSlot.withdrawal).toBeGreaterThan(0);
    expect(rothSlot?.rothWithdrawal ?? 0).toBe(0);
  });

  it("without filingStatus, degenerates to the pre-v0.7.9 fixed Roth-then-brokerage order (no regression for callers that don't pass it)", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 10000,
      taxFree: 30000,
      afterTax: 100000,
      afterTaxBasis: 0,
    });
    // Need exceeds Traditional-cap + all available Roth, so brokerage must
    // be touched too -- proves it's drawn AFTER Roth is exhausted, not
    // instead of/before it.
    const result = routeWithdrawalsBracketFilling(120000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.12,
      taxableSS: 0,
      // filingStatus intentionally omitted
    });
    const rothSlot =
      slotFor(result.slots, "401k") ?? slotFor(result.slots, "ira");
    const brokSlot = slotFor(result.slots, "brokerage")!;
    expect(rothSlot?.rothWithdrawal ?? 0).toBeGreaterThan(0);
    expect(brokSlot.withdrawal).toBeGreaterThan(0);
  });

  it("merges traditional and roth slots for the same category", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 50000,
      taxFree: 50000,
    });
    const result = routeWithdrawalsBracketFilling(80000, config, balances, {
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.1,
      taxableSS: 0,
    });
    // 401k should have both trad and roth in same slot (merged)
    const s401k = slotFor(result.slots, "401k")!;
    if (s401k.traditionalWithdrawal > 0 && s401k.rothWithdrawal > 0) {
      expect(s401k.withdrawal).toBe(
        s401k.traditionalWithdrawal + s401k.rothWithdrawal,
      );
    }
  });

  // -------------------------------------------------------------------------
  // conversionTarget — reserved-room fix
  // -------------------------------------------------------------------------

  it("reserves discretionary-tier room up to conversionTarget's own bracket cap, not rothBracketTarget's, when the two differ", () => {
    // Same inputs throughout except conversionTarget. Before this fix,
    // the reservation always used rothBracketTarget's cap (0.32 here,
    // a huge cap that reserves nearly all remaining Traditional room and
    // inflates the ordinary-income floor, pricing Roth growth as
    // expensive). A real, lower conversionTarget reserves less, lowers
    // the floor, and should price Roth growth relatively cheaper —
    // shifting some of the discretionary draw from brokerage to Roth.
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 5000,
      taxFree: 200000,
      afterTax: 30000,
      afterTaxBasis: 0, // all gains -- worst case for brokerage's cost
    });
    const routeWith = (conversionTarget: number) =>
      routeWithdrawalsBracketFilling(60000, config, balances, {
        taxBrackets: TEST_BRACKETS,
        ltcgBrackets: shippedTaxTables().ltcgBrackets,
        rothBracketTarget: 0.32,
        conversionTarget,
        conversionsEnabled: true,
        taxableSS: 40000,
        filingStatus: "MFJ",
        ranking: allGrowthRanking(balances),
        magiBeforeThisDraw: 0,
      });

    // conversionTarget === rothBracketTarget: no-op, reproduces the cap
    // used before this field existed.
    const control = routeWith(0.32);
    // A materially lower real conversion target.
    const withLowerTarget = routeWith(0.1);

    const rothCost = (r: typeof control) =>
      r.tierBreakdown?.find((t) => t.source === "roth")?.costRate;

    // Lower reserved room -> lower ordinary-income floor -> Roth growth
    // priced at the 12% bracket it now lands in, not the 35% one.
    expect(rothCost(control)).toBe(0.35);
    expect(rothCost(withLowerTarget)).toBe(0.12);
  });

  it("omitting conversionTarget reproduces the exact same output as before this field existed (no regression for existing callers)", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances({
      preTax: 5000,
      taxFree: 200000,
      afterTax: 30000,
      afterTaxBasis: 0,
    });
    const bracketInfo = {
      taxBrackets: TEST_BRACKETS,
      ltcgBrackets: shippedTaxTables().ltcgBrackets,
      rothBracketTarget: 0.32,
      conversionsEnabled: true,
      taxableSS: 40000,
      filingStatus: "MFJ" as const,
      ranking: allGrowthRanking(balances),
      magiBeforeThisDraw: 0,
    };
    const withoutField = routeWithdrawalsBracketFilling(
      60000,
      config,
      balances,
      bracketInfo,
    );
    const withEqualField = routeWithdrawalsBracketFilling(
      60000,
      config,
      balances,
      { ...bracketInfo, conversionTarget: 0.32 },
    );
    expect(withoutField.slots).toEqual(withEqualField.slots);
  });
});

describe("a Roth 401(k) under 59½, reached through Rule of 55", () => {
  it("is drawn past the Traditional cap at its taxed-growth share of the ordinary rate", () => {
    // Ann is 57 and separated in 2025. Her Roth 401(k) holds 200,000 with
    // 120,000 of basis, so 40% of a dollar is taxed growth. Traditional fills
    // the 12% bracket; past it each Roth 401(k) dollar costs 40% × 22%.
    const roth401k = {
      ...acct("Ann Roth 401k", "401k", 200_000, 1, "taxFree"),
      ruleOf55: {
        eligible: true,
        separationYear: 2025,
        source: "explicit" as const,
        knownFutureSeparationYear: null,
      },
      rothBasisMeta: {
        year: 2026,
        contributionBasis: 120_000,
        conversionBasis: 0,
        latestConversionYear: null,
        conversionLayers: [],
        isSeeded: true,
        updatedAt: new Date(2026, 0, 1),
      },
    };
    const born = (personId: number) => ({
      personId,
      personName: personId === 1 ? "Ann" : "Bo",
      birthYear: 1969,
      startAge: 70,
      annualAmount: 0,
    });
    const row = runOneYear(
      household(
        [
          {
            ...acct("Ann Traditional 401k", "401k", 300_000, 1),
            ruleOf55: roth401k.ruleOf55,
          },
          roth401k,
        ],
        {
          currentAge: 57,
          birthYear: 1969,
          perPersonBirthYears: [1969, 1969],
          socialSecurityEntries: [born(1), born(2)],
          annualExpenses: 200_000,
          decumulationAnnualExpenses: 200_000,
        },
        {
          withdrawalRoutingMode: "bracket_filling",
          distributionTaxRates: {
            rothBracketOverlay: true,
            ...shippedTaxTables(),
            traditionalFallbackRate: 0.22,
            roth: 0,
            hsa: 0,
            brokerage: 0.15,
            rothBracketTarget: 0.12,
            taxBrackets: TEST_BRACKETS,
          },
        },
      ),
    );
    if (row.phase !== "decumulation") throw new Error("the year isn't retired");
    const roth = (row.discretionaryTierBreakdown ?? []).filter(
      (t) => t.source === "roth",
    );
    expect(roth.length).toBeGreaterThan(0);
    for (const tier of roth) expect(tier.costRate).toBeCloseTo(0.4 * 0.22, 6);
  });
});
