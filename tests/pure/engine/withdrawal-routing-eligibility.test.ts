/**
 * routeForMode's dispatch around what a year may draw: open money first, then
 * locked money by its penalty rate; the Portfolio-parented exclusion; and the
 * bracket room the Roth-bracket overlay surfaces in waterfall mode.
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
import { LTCG, lockedBalances, slotFor } from "./withdrawal-routing-helpers";

const MODES = ["waterfall", "percentage", "bracket_filling"] as const;

/** The locked 401(k) comes first in the household's order, so any draw that
 *  spares it is the rule's doing. */
const LOCKED_FIRST: AccountCategory[] = [
  "401k",
  "403b",
  "ira",
  "brokerage",
  "hsa",
];

/** What each category pays toward `need`, and what is left unmet. */
function draw(
  need: number,
  config: ReturnType<typeof makeDecumulationConfig>,
  balances: AccountBalances,
  eligibility: EligibilityRecord | undefined,
  nonRetirement: NonRetirementExclusion = noPortfolioMoney(),
) {
  const result = routeForMode(
    need,
    config,
    balances,
    {
      ltcgBrackets: LTCG,
      taxableSS: 0,
      taxBrackets: TEST_BRACKETS,
      ranking: noHeldRanking(balances, 2030),
    },
    eligibility,
    nonRetirement,
  );
  const from = (category: AccountCategory) =>
    slotFor(result.slots, category)?.withdrawal ?? 0;
  return { result, from, unmet: result.unmetNeed ?? 0 };
}

const zeroByCategory = () =>
  Object.fromEntries(getAllCategories().map((c) => [c, 0])) as Record<
    AccountCategory,
    number
  >;

const portfolioMoneyIn = (
  category: AccountCategory,
  amount: number,
): NonRetirementExclusion => ({
  total: { ...zeroByCategory(), [category]: amount },
  trad: zeroByCategory(),
  roth: zeroByCategory(),
  grandTotal: amount,
});

/** 100,000 locked in a 401(k), 60,000 open in brokerage, and an HSA of
 *  50,000, all of it locked at 20%. */
function lockedWithHsa() {
  const { balances, eligibility } = lockedBalances({
    hsa: { structure: "single_bucket", balance: 50_000 },
  });
  return {
    balances,
    eligibility: {
      ...eligibility,
      totalPenaltyExposed: 150_000,
      penaltyExposedTotal: { ...eligibility.penaltyExposedTotal, hsa: 50_000 },
    },
  };
}

describe("routeForMode: open money first, locked money last", () => {
  const waterfall = makeDecumulationConfig({
    withdrawalRoutingMode: "waterfall",
    withdrawalOrder: LOCKED_FIRST,
  });

  it("leaves the locked 401(k) alone while open brokerage covers the need", () => {
    const { balances, eligibility } = lockedBalances();
    const { from, unmet } = draw(20_000, waterfall, balances, eligibility);
    expect([from("brokerage"), from("401k"), unmet]).toEqual([20_000, 0, 0]);
  });

  it.each(MODES)(
    "%s: locked money pays only what open money can't, and the need is met",
    (mode) => {
      const { balances, eligibility } = lockedBalances();
      const config = makeDecumulationConfig({
        withdrawalRoutingMode: mode,
        withdrawalOrder: LOCKED_FIRST,
        withdrawalSplits: {
          "401k": 0.5,
          "403b": 0,
          hsa: 0,
          ira: 0,
          brokerage: 0.5,
        },
      });
      const { from, unmet } = draw(90_000, config, balances, eligibility);
      expect([from("brokerage"), from("401k"), unmet]).toEqual([
        60_000, 30_000, 0,
      ]);
    },
  );

  it.each(MODES)("%s: money at 10% is drawn before an HSA's at 20%", (mode) => {
    const { balances, eligibility } = lockedWithHsa();
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: mode,
      // The household's own order puts the HSA first.
      withdrawalOrder: ["hsa", "401k", "403b", "ira", "brokerage"],
      withdrawalSplits: {
        "401k": 0.2,
        "403b": 0,
        hsa: 0.6,
        ira: 0,
        brokerage: 0.2,
      },
    });
    const at10 = draw(150_000, config, balances, eligibility);
    expect([
      at10.from("brokerage"),
      at10.from("401k"),
      at10.from("hsa"),
    ]).toEqual([60_000, 90_000, 0]);
    const at20 = draw(180_000, config, balances, eligibility);
    expect([
      at20.from("brokerage"),
      at20.from("401k"),
      at20.from("hsa"),
      at20.unmet,
    ]).toEqual([60_000, 100_000, 20_000, 0]);
  });

  it("unmet need is what is left once every account is empty", () => {
    const { balances, eligibility } = lockedWithHsa();
    const { result, unmet } = draw(250_000, waterfall, balances, eligibility);
    expect(result.slots.reduce((sum, s) => sum + s.withdrawal, 0)).toBe(
      210_000,
    );
    expect(unmet).toBe(40_000);
    expect(result).not.toHaveProperty("nonRetirementShortfall");
  });

  it("a yearly cap on an account holds across both draws", () => {
    // Brokerage may pay 10,000 a year and the 401(k) 5,000: 5,000 of the
    // 20,000 is left unmet, though both still hold money.
    const { balances, eligibility } = lockedBalances();
    const capped = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: LOCKED_FIRST,
      withdrawalAccountCaps: {
        "401k": 5_000,
        "403b": null,
        ira: null,
        hsa: null,
        brokerage: 10_000,
      },
    });
    const { result, from, unmet } = draw(20_000, capped, balances, eligibility);
    expect([from("brokerage"), from("401k"), unmet]).toEqual([
      10_000, 5_000, 5_000,
    ]);
    // Each account's cap is noted once, whichever draw reached it.
    expect(result.warnings).toEqual([
      {
        kind: "withdrawal-capped",
        category: "brokerage",
        cap: 10_000,
        remaining: 10_000,
      },
      {
        kind: "withdrawal-capped",
        category: "401k",
        cap: 5_000,
        remaining: 5_000,
      },
    ]);
  });

  it("a partly open account pays its open part first, its locked part last", () => {
    // A Roth IRA of 50,000 with 20,000 of contributions, beside 60,000 of
    // brokerage: the first 80,000 bears nothing.
    const balances = makeAccountBalances({
      preTax: 0,
      taxFree: 0,
      hsa: 0,
      afterTax: 60_000,
      afterTaxBasis: 60_000,
    });
    balances.ira = {
      structure: "roth_traditional",
      traditional: 0,
      roth: 50_000,
    };
    const eligibility: EligibilityRecord = {
      byKey: new Map(),
      totalPenaltyExposed: 30_000,
      penaltyExposedTrad: zeroByCategory(),
      penaltyExposedRoth: { ...zeroByCategory(), ira: 30_000 },
      penaltyExposedTotal: { ...zeroByCategory(), ira: 30_000 },
    };
    const open = draw(80_000, waterfall, balances, eligibility);
    expect([open.from("ira"), open.from("brokerage")]).toEqual([
      20_000, 60_000,
    ]);
    const past = draw(90_000, waterfall, balances, eligibility);
    expect([past.from("ira"), past.from("brokerage")]).toEqual([
      30_000, 60_000,
    ]);
  });

  it("with nothing locked, the household's own order decides", () => {
    const { balances, eligibility } = lockedBalances();
    const { result, from } = draw(20_000, waterfall, balances, {
      ...eligibility,
      totalPenaltyExposed: 0,
      penaltyExposedTrad: zeroByCategory(),
      penaltyExposedTotal: zeroByCategory(),
    });
    expect([from("401k"), from("brokerage")]).toEqual([20_000, 0]);
    expect(result.slots).toEqual(
      draw(20_000, waterfall, balances, undefined).result.slots,
    );
  });
});

// ---------------------------------------------------------------------------
// routeForMode — nonRetirement exclusion
// ---------------------------------------------------------------------------

describe("routeForMode (nonRetirement exclusion)", () => {
  const brokerageOnly = makeDecumulationConfig({
    withdrawalRoutingMode: "waterfall",
    withdrawalOrder: ["brokerage"],
  });

  it("excludes the Portfolio-parented amount from the category's routable balance", () => {
    const { result, from, unmet } = draw(
      50_000,
      brokerageOnly,
      makeAccountBalances({ afterTax: 100_000 }),
      undefined,
      portfolioMoneyIn("brokerage", 80_000),
    );
    // Only $20,000 of the $100,000 brokerage balance is Retirement-parented
    // -- the category can supply at most that much.
    expect(from("brokerage")).toBe(20_000);
    expect(unmet).toBe(30_000);
    expect(result.nonRetirementShortfall).toBe(30_000);
  });

  it("locked Retirement money pays before the shortfall is laid to Portfolio money", () => {
    const { balances, eligibility } = lockedBalances({
      brokerage: { structure: "basis_tracking", balance: 100_000, basis: 0 },
    });
    const { result, from, unmet } = draw(
      150_000,
      makeDecumulationConfig({
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: LOCKED_FIRST,
      }),
      balances,
      eligibility,
      portfolioMoneyIn("brokerage", 90_000),
    );
    expect([from("brokerage"), from("401k"), unmet]).toEqual([
      10_000, 100_000, 40_000,
    ]);
    expect(result.nonRetirementShortfall).toBe(40_000);
  });

  it("a year with no Portfolio money passes a zero exclusion: nothing is held back and no shortfall is laid to it", () => {
    // Every year that routes has its exclusion.
    expectTypeOf(routeForMode)
      .parameter(5)
      .toEqualTypeOf<NonRetirementExclusion>();
    const { result, from, unmet } = draw(
      150_000,
      brokerageOnly,
      makeAccountBalances({ afterTax: 100_000 }),
      undefined,
    );
    expect(from("brokerage")).toBe(100_000);
    expect(unmet).toBe(50_000);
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

  it("stays undefined when no rothBracketTarget is set (overlay never applies)", () => {
    const { result } = draw(
      80000,
      makeDecumulationConfig({ withdrawalRoutingMode: "waterfall" }),
      makeAccountBalances({ preTax: 300000 }),
      undefined,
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
