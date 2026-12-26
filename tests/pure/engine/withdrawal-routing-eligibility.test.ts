/**
 * routeForMode's dispatch around what a year may draw: the penalty-free
 * partition (Tier B), the Portfolio-parented exclusion, and the bracket room
 * the Roth-bracket overlay surfaces in waterfall mode.
 */
import { describe, it, expect, expectTypeOf } from "vitest";
import { routeForMode } from "@/lib/pure/engine/withdrawal-routing";
import { computeBracketTraditionalCap } from "@/lib/pure/engine/withdrawal-routing/caps";
import {
  makeDecumulationConfig,
  makeAccountBalances,
  TEST_BRACKETS,
} from "../fixtures/engine-fixtures";
import { getAllCategories } from "@/lib/config/account-types";
import type { AccountCategory } from "@/lib/config/account-types";
import type { AccountBalances } from "@/lib/pure/accounts/account-balances.types";
import type {
  EligibilityRecord,
  NonRetirementExclusion,
} from "@/lib/pure/accounts/eligibility";
import { shippedTaxTables } from "../../helpers/tax-data";
import { noHeldRanking, noPortfolioMoney } from "../fixtures/no-held-ledger";
import {
  LTCG,
  allowedAccountEligibility,
  lockedBalances,
  slotFor,
} from "./withdrawal-routing-helpers";

// ---------------------------------------------------------------------------
// routeForMode — Tier B eligibility gate
// ---------------------------------------------------------------------------

describe("routeForMode (Tier B eligibility gate)", () => {
  it("routes entirely away from a locked 401k to eligible brokerage, even though 401k is first in withdrawalOrder", () => {
    const { balances, eligibility } = lockedBalances();
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const result = routeForMode(
      20000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      eligibility,
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "401k")?.withdrawal ?? 0).toBe(0);
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(20000);
  });

  it("draws exactly $0 from a fully-locked category in pass 1 when penaltyExposedTrad equals the category's real balance exactly (v0.7.8 indBal reconciliation follow-up)", () => {
    // subtractLocked's arithmetic is exact: a category whose locked amount
    // equals its balance draws exactly $0 in pass 1. The two always agree,
    // since the category is its parts' sum.
    const balances = lockedBalances().balances;
    // Exactly equal to balances["401k"].traditional (100000).
    const lockedTrad = {
      "401k": 100000,
      "403b": 0,
      ira: 0,
      hsa: 0,
      brokerage: 0,
    };
    const lockedRoth = {
      "401k": 0,
      "403b": 0,
      ira: 0,
      hsa: 0,
      brokerage: 0,
    };
    const lockedTotal = {
      "401k": 100000,
      "403b": 0,
      ira: 0,
      hsa: 0,
      brokerage: 0,
    };
    const fullyLockedEligibility: EligibilityRecord = {
      byKey: new Map(),
      totalPenaltyExposed: 100000,
      penaltyExposedTrad: lockedTrad,
      penaltyExposedRoth: lockedRoth,
      penaltyExposedTotal: lockedTotal,
      penaltyExposedTradStillExcluded: lockedTrad,
      penaltyExposedRothStillExcluded: lockedRoth,
      penaltyExposedTotalStillExcluded: lockedTotal,
      totalPenaltyExposedStillExcluded: 100000,
      reachableByCategory: {}, // no reachability cap
    };
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      // 401k first in order -- if pass 1 leaked even a cent of "eligible"
      // balance from it, waterfall mode would draw that cent from 401k
      // before touching brokerage.
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const result = routeForMode(
      20000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      fullyLockedEligibility,
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "401k")?.withdrawal ?? 0).toBe(0);
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(20000);
  });

  it("v0.7.8 penalty-hard-exclusion: leaves the need unfunded (penaltyAvoidedShortfall) instead of falling through to the locked 401k — hard exclusion, not the old soft model", () => {
    // This reverses Group 0 § Q0's soft-lock fallback (explicit user
    // direction: "do not take money if it includes a penalty"). It
    // replaces the old "falls through to the locked 401k... soft model"
    // test, which asserted the exact behavior this pass exists to remove.
    const { balances, eligibility } = lockedBalances();
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
      avoidPenalizedWithdrawals: true,
    });
    // Need ($90k) exceeds brokerage's full balance ($60k) — under hard
    // exclusion the remaining $30k stays unmet, it never reaches the
    // locked 401k.
    const result = routeForMode(
      90000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      eligibility,
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "401k")?.withdrawal ?? 0).toBe(0);
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(60000);
    expect(result.unmetNeed).toBeCloseTo(30000, -1);
    expect(result.penaltyAvoidedShortfall).toBeCloseTo(30000, -1);
  });

  it("avoidPenalizedWithdrawals: false routes against full balances, ignoring the exposure partition entirely (pre-v0.7.8-penalty-pass routing)", () => {
    // avoidPenalizedWithdrawals is the only lever deciding whether
    // penalty-exposed money is reachable at all under the hard-exclusion
    // rule. (The `preferPenaltyFreeSources` flag once proposed alongside
    // it was never wired into routing and was later deleted.)
    const { balances, eligibility } = lockedBalances();
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
      avoidPenalizedWithdrawals: false,
    });
    const result = routeForMode(
      20000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      eligibility,
      noPortfolioMoney(),
    );
    // Configured order wins: 401k (first in withdrawalOrder) drawn from
    // directly, brokerage untouched — identical to passing no eligibility
    // record at all.
    expect(slotFor(result.slots, "401k")?.withdrawal).toBe(20000);
    expect(slotFor(result.slots, "brokerage")?.withdrawal ?? 0).toBe(0);

    const withoutEligibility = routeForMode(
      20000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      undefined,
      noPortfolioMoney(),
    );
    expect(result.slots).toEqual(withoutEligibility.slots);
  });

  it("is a byte-identical no-op when eligibility.totalPenaltyExposed is 0", () => {
    const { balances, eligibility } = lockedBalances();
    const noLock: EligibilityRecord = {
      ...eligibility,
      totalPenaltyExposed: 0,
      totalPenaltyExposedStillExcluded: 0,
    };
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const withRecord = routeForMode(
      20000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      noLock,
      noPortfolioMoney(),
    );
    const withoutRecord = routeForMode(
      20000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      undefined,
      noPortfolioMoney(),
    );
    expect(withRecord.slots).toEqual(withoutRecord.slots);
  });

  it("account caps apply within the penalty-free partition — capped brokerage headroom is not backfilled from the locked 401k", () => {
    // Formerly "decrements pass-2 config so it can't re-spend pass-1's
    // account cap headroom" — that test asserted the old two-pass
    // fallthrough (residual reaching the locked 401k). Pass 2 no longer
    // exists: the
    // $10k the brokerage cap can't cover now stays unmet instead.
    const { balances, eligibility } = lockedBalances();
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["brokerage", "401k", "403b", "ira", "hsa"],
      withdrawalAccountCaps: {
        "401k": null,
        "403b": null,
        ira: null,
        hsa: null,
        brokerage: 10000,
      },
      avoidPenalizedWithdrawals: true,
    });
    const result = routeForMode(
      20000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      eligibility,
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(10000);
    expect(slotFor(result.slots, "401k")?.withdrawal ?? 0).toBe(0);
    expect(result.unmetNeed).toBeCloseTo(10000, -1);
    expect(result.penaltyAvoidedShortfall).toBeCloseTo(10000, -1);
  });

  // Acceptance criterion 10: unmetNeed and penaltyAvoidedShortfall are both
  // populated (typed and separated) in all three routing modes -- not just
  // waterfall, which the tests above already cover.
  it.each(["waterfall", "percentage", "bracket_filling"] as const)(
    "criterion 10: populates unmetNeed AND penaltyAvoidedShortfall in %s mode when only penalty-exposed money remains",
    (mode) => {
      const { balances, eligibility } = lockedBalances();
      const config = makeDecumulationConfig({
        withdrawalRoutingMode: mode,
        withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
        withdrawalSplits: {
          "401k": 0.5,
          "403b": 0,
          hsa: 0,
          ira: 0,
          brokerage: 0.5,
        },
        avoidPenalizedWithdrawals: true,
      });
      // Need exceeds eligible brokerage ($60k) -- the rest is only
      // reachable via the locked 401k, which must stay untouched.
      const result = routeForMode(
        90000,
        config,
        balances,
        {
          ltcgBrackets: LTCG,
          taxableSS: 0,
          taxBrackets: TEST_BRACKETS,
          ranking: noHeldRanking(balances, 2030),
        },
        eligibility,
        noPortfolioMoney(),
      );
      expect(slotFor(result.slots, "401k")?.withdrawal ?? 0).toBe(0);
      expect(result.unmetNeed).toBeGreaterThan(0);
      expect(result.penaltyAvoidedShortfall).toBeGreaterThan(0);
    },
  );

  it("criterion 10: a genuinely broke household (no eligibility record at all) reports unmetNeed with penaltyAvoidedShortfall left undefined", () => {
    const balances = makeAccountBalances({
      preTax: 5000,
      taxFree: 0,
      hsa: 0,
      afterTax: 0,
      afterTaxBasis: 0,
    });
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k"],
    });
    const result = routeForMode(
      50000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      undefined,
      noPortfolioMoney(),
    );
    expect(result.unmetNeed).toBeGreaterThan(0);
    expect(result.penaltyAvoidedShortfall ?? 0).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// routeForMode — nonRetirement exclusion
// ---------------------------------------------------------------------------

describe("routeForMode (nonRetirement exclusion, R49)", () => {
  function zeroByCat() {
    return Object.fromEntries(getAllCategories().map((c) => [c, 0])) as Record<
      AccountCategory,
      number
    >;
  }
  function nonRetirementFor(cat: AccountCategory, amount: number) {
    const total = zeroByCat();
    total[cat] = amount;
    return {
      total,
      trad: zeroByCat(),
      roth: zeroByCat(),
      grandTotal: amount,
    };
  }

  it("excludes the Portfolio-parented amount from the category's routable balance", () => {
    const balances = makeAccountBalances({ afterTax: 100000 });
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["brokerage"],
    });
    const nonRetirement = nonRetirementFor("brokerage", 80000);
    const result = routeForMode(
      50000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      undefined,
      nonRetirement,
    );
    // Only $20,000 of the $100,000 brokerage balance is Retirement-parented
    // -- the category can supply at most that much.
    expect(slotFor(result.slots, "brokerage")?.withdrawal ?? 0).toBe(20000);
    expect(result.unmetNeed).toBeCloseTo(30000, 2);
    expect(result.nonRetirementShortfall).toBeCloseTo(30000, 2);
  });

  it("names the shortfall distinctly from penaltyAvoidedShortfall when both sources are active", () => {
    const { balances, eligibility } = lockedBalances({
      brokerage: { structure: "basis_tracking", balance: 100000, basis: 0 },
    });
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "brokerage"],
    });
    const nonRetirement = nonRetirementFor("brokerage", 90000);
    const result = routeForMode(
      50000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      eligibility, // 401k fully penalty-exposed, still excluded
      nonRetirement, // brokerage 90% Portfolio-parented
    );
    expect(result.unmetNeed).toBeGreaterThan(0);
    expect(result.penaltyAvoidedShortfall).toBeGreaterThan(0);
    expect(result.nonRetirementShortfall).toBeGreaterThan(0);
    // Neither figure alone accounts for the full unmet need, and neither
    // exceeds it -- they're independent, bounded partitions of the same
    // shortfall, not a blended figure.
    expect(result.penaltyAvoidedShortfall!).toBeLessThanOrEqual(
      result.unmetNeed!,
    );
    expect(result.nonRetirementShortfall!).toBeLessThanOrEqual(
      result.unmetNeed!,
    );
  });

  it("a year with no Portfolio money passes a zero exclusion: nothing is held back and no shortfall is laid to it", () => {
    const balances = makeAccountBalances({ afterTax: 100000 });
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["brokerage"],
    });
    const info = {
      ltcgBrackets: LTCG,
      taxableSS: 0,
      ranking: noHeldRanking(balances, 2030),
    };
    // Every year that routes has its exclusion.
    expectTypeOf(routeForMode)
      .parameter(5)
      .toEqualTypeOf<NonRetirementExclusion>();
    const result = routeForMode(
      150000,
      config,
      balances,
      info,
      undefined,
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(100000);
    expect(result.unmetNeed).toBe(50000);
    expect(result).not.toHaveProperty("nonRetirementShortfall");
  });

  it("a zero exclusion beside a penalty exclusion lays the whole shortfall to the penalty", () => {
    const { balances, eligibility } = lockedBalances();
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const result = routeForMode(
      80000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      eligibility,
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(60000);
    expect(slotFor(result.slots, "401k")?.withdrawal ?? 0).toBe(0);
    expect(result.unmetNeed).toBe(20000);
    expect(result.penaltyAvoidedShortfall).toBe(20000);
    expect(result).not.toHaveProperty("nonRetirementShortfall");
  });

  it("a zero exclusion on the last-resort path lays no shortfall to Portfolio money", () => {
    const balances: AccountBalances = {
      "401k": { structure: "roth_traditional", traditional: 100000, roth: 0 },
      "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
      ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
      hsa: { structure: "single_bucket", balance: 0 },
      brokerage: { structure: "basis_tracking", balance: 60000, basis: 30000 },
    };
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const result = routeForMode(
      200000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      allowedAccountEligibility(),
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(60000);
    expect(slotFor(result.slots, "401k")?.withdrawal).toBe(100000);
    expect(result.unmetNeed).toBe(40000);
    expect(result.penaltyAvoidedShortfall).toBe(0);
    expect(result).not.toHaveProperty("nonRetirementShortfall");
  });
});

// ---------------------------------------------------------------------------
// Waterfall + Roth-bracket-overlay: bracketRoom.traditionalCap surfaced
// (deliberately NOT mode-gated).
// ---------------------------------------------------------------------------

describe("routeForMode (waterfall + Roth-bracket-overlay surfaces bracketRoom.traditionalCap)", () => {
  const SD = 30000;
  const bracketInfo = {
    taxBrackets: TEST_BRACKETS,
    ltcgBrackets: shippedTaxTables().ltcgBrackets,
    rothBracketTarget: 0.22,
    taxableSS: 0,
    standardDeduction: SD,
  };

  it("populates bracketRoom for waterfall once the overlay applies, matching computeBracketTraditionalCap directly", () => {
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["brokerage", "401k", "ira", "403b", "hsa"], // deliberately NOT trad-first
    });
    const balances = makeAccountBalances({
      preTax: 300000,
      afterTax: 100000,
      afterTaxBasis: 100000,
    });
    const info = { ...bracketInfo, ranking: noHeldRanking(balances, 2030) };
    const result = routeForMode(
      80000,
      config,
      balances,
      info,
      undefined,
      noPortfolioMoney(),
    );
    expect(result.bracketRoom?.traditionalCap).toBe(
      computeBracketTraditionalCap(info),
    );
    expect(result.bracketRoom?.traditionalCap).toBeGreaterThan(0);
  });

  it("stays undefined when no rothBracketTarget is set (overlay never applies — byte-identical to pre-fix)", () => {
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
    });
    const balances = makeAccountBalances({ preTax: 300000 });
    const result = routeForMode(
      80000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      undefined,
      noPortfolioMoney(),
    );
    expect(result.bracketRoom).toBeUndefined();
  });

  it("stays undefined when there's no tax bracket data (overlay never applies)", () => {
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
    });
    const balances = makeAccountBalances({ preTax: 300000 });
    const result = routeForMode(
      80000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        rothBracketTarget: 0.22,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      undefined,
      noPortfolioMoney(),
    );
    expect(result.bracketRoom).toBeUndefined();
  });

  it("reports the SAME cap value as bracket_filling mode for identical bracket inputs (same underlying computeBracketTraditionalCap call)", () => {
    const balances = makeAccountBalances({
      preTax: 300000,
      afterTax: 100000,
      afterTaxBasis: 100000,
    });
    const waterfallResult = routeForMode(
      80000,
      makeDecumulationConfig({ withdrawalRoutingMode: "waterfall" }),
      balances,
      { ...bracketInfo, ranking: noHeldRanking(balances, 2030) },
      undefined,
      noPortfolioMoney(),
    );
    const bracketFillingResult = routeForMode(
      80000,
      makeDecumulationConfig({ withdrawalRoutingMode: "bracket_filling" }),
      balances,
      { ...bracketInfo, ranking: noHeldRanking(balances, 2030) },
      undefined,
      noPortfolioMoney(),
    );
    expect(waterfallResult.bracketRoom).toEqual(
      bracketFillingResult.bracketRoom,
    );
  });
});
