/**
 * The waterfall and percentage routing modes, each called directly.
 * Bracket filling is in withdrawal-routing-bracket-filling.test.ts. The
 * routeForMode dispatch is in withdrawal-routing-eligibility.test.ts.
 */
import { describe, it, expect } from "vitest";
import { routeWithdrawalsWaterfall } from "@/lib/pure/engine/withdrawal-routing/waterfall";
import { routeWithdrawalsPercentage } from "@/lib/pure/engine/withdrawal-routing/percentage";
import {
  warningsAcrossPasses,
  withoutUnmetWarning,
} from "@/lib/pure/engine/withdrawal-routing/pass-warnings";
import {
  makeDecumulationConfig,
  makeAccountBalances,
} from "../fixtures/engine-fixtures";
import type { AccountCategory } from "@/lib/config/account-types";
import { noteTexts } from "../../helpers/note-texts";
import { slotFor } from "./withdrawal-routing-helpers";

// ---------------------------------------------------------------------------
// Waterfall
// ---------------------------------------------------------------------------

describe("waterfall routing", () => {
  it("drains accounts in withdrawal order", () => {
    const config = makeDecumulationConfig({
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const balances = makeAccountBalances({
      preTax: 100000,
      taxFree: 50000,
      hsa: 20000,
      afterTax: 80000,
      afterTaxBasis: 40000,
    });
    const { slots, warnings } = routeWithdrawalsWaterfall(
      30000,
      config,
      balances,
    );
    // Should draw from 401k first
    const s401k = slotFor(slots, "401k")!;
    expect(s401k.withdrawal).toBeGreaterThan(0);
    expect(warnings).toHaveLength(0);
  });

  it("respects account caps and overflows to next account", () => {
    const config = makeDecumulationConfig({
      withdrawalOrder: ["401k", "ira", "brokerage", "hsa"],
      withdrawalAccountCaps: {
        "401k": 10000,
        "403b": null,
        ira: null,
        hsa: null,
        brokerage: null,
      },
    });
    const balances = makeAccountBalances({ preTax: 200000 });
    const { slots, warnings } = routeWithdrawalsWaterfall(
      25000,
      config,
      balances,
    );
    const s401k = slotFor(slots, "401k")!;
    expect(s401k.withdrawal).toBe(10000);
    expect(s401k.cappedByAccount).toBe(true);
    // Remaining should go to IRA
    const sIra = slotFor(slots, "ira")!;
    expect(sIra.withdrawal).toBe(15000);
    expect(warnings.length).toBeGreaterThan(0);
  });

  it("draws traditional first when tax preference is traditional", () => {
    const config = makeDecumulationConfig({
      withdrawalOrder: ["401k"],
      withdrawalTaxPreference: {
        "401k": "traditional",
        "403b": null,
        ira: null,
        hsa: null,
        brokerage: null,
      } as Record<AccountCategory, "traditional" | "roth" | null>,
    });
    const balances = makeAccountBalances({
      preTax: 100000,
      taxFree: 100000,
    });
    const { slots } = routeWithdrawalsWaterfall(30000, config, balances);
    const s = slotFor(slots, "401k")!;
    expect(s.traditionalWithdrawal).toBeGreaterThan(0);
    expect(s.traditionalWithdrawal).toBeGreaterThanOrEqual(s.rothWithdrawal);
  });

  it("draws roth first when tax preference is roth", () => {
    const config = makeDecumulationConfig({
      withdrawalOrder: ["401k"],
      withdrawalTaxPreference: {
        "401k": "roth",
        "403b": null,
        ira: null,
        hsa: null,
        brokerage: null,
      } as Record<AccountCategory, "traditional" | "roth" | null>,
    });
    const balances = makeAccountBalances({
      preTax: 100000,
      taxFree: 100000,
    });
    const { slots } = routeWithdrawalsWaterfall(30000, config, balances);
    const s = slotFor(slots, "401k")!;
    expect(s.rothWithdrawal).toBeGreaterThan(0);
    expect(s.rothWithdrawal).toBeGreaterThanOrEqual(s.traditionalWithdrawal);
  });

  it("applies cross-account traditional withdrawal cap", () => {
    const config = makeDecumulationConfig({
      withdrawalOrder: ["401k", "ira", "brokerage", "hsa"],
      withdrawalTaxTypeCaps: { traditional: 20000, roth: null },
    });
    const balances = makeAccountBalances({
      preTax: 300000,
      taxFree: 200000,
    });
    const { slots } = routeWithdrawalsWaterfall(60000, config, balances);
    const totalTrad = slots.reduce((s, sl) => s + sl.traditionalWithdrawal, 0);
    expect(totalTrad).toBeLessThanOrEqual(20000);
  });

  it("drops a pass's Traditional cap line and keeps its other lines", () => {
    const config = makeDecumulationConfig({
      withdrawalOrder: ["401k"],
      withdrawalTaxTypeCaps: { traditional: 20000, roth: null },
    });
    const balances = makeAccountBalances({
      preTax: 100000,
      taxFree: 0,
      hsa: 0,
      afterTax: 0,
      afterTaxBasis: 0,
    });
    const { warnings } = routeWithdrawalsWaterfall(30000, config, balances);
    expect(warnings).toEqual([
      { kind: "traditional-cap-unmet", unmet: 10000, category: "401k" },
    ]);
    const other = {
      kind: "withdrawal-capped",
      category: "401k",
      cap: 5000,
      remaining: 1000,
    } as const;
    expect(withoutUnmetWarning([...warnings, other])).toEqual([other]);
    // The later pass's own unmet note stays, as does its note on another
    // account's cap; a note on the splits, the same in both, is said once.
    const splits = {
      kind: "withdrawal-splits-off" as const,
      sum: 0,
      belowZero: [],
    };
    const hsaCap = { ...other, category: "hsa" } as const;
    expect(
      warningsAcrossPasses(
        [...warnings, other, splits],
        [...warnings, hsaCap, splits],
      ),
    ).toEqual([other, splits, ...warnings, hsaCap]);
  });

  it("two passes past the bracket target read as one note, for their total", () => {
    const past = (amount: number) =>
      ({ kind: "past-bracket-target", amount }) as const;
    expect(warningsAcrossPasses([past(1000.1)], [past(500.2)])).toEqual([
      past(1500.3),
    ]);
    expect(warningsAcrossPasses([], [past(500)])).toEqual([past(500)]);
  });

  it("returns an unmet need as a number, with no sentence about it", () => {
    const config = makeDecumulationConfig({
      withdrawalOrder: ["401k"],
    });
    const balances = makeAccountBalances({
      preTax: 5000,
      taxFree: 5000,
      hsa: 0,
      afterTax: 0,
      afterTaxBasis: 0,
    });
    const { warnings, unmetNeed, slots } = routeWithdrawalsWaterfall(
      100000,
      config,
      balances,
    );
    const drawn = slots.reduce((s, sl) => s + sl.withdrawal, 0);
    expect(unmetNeed).toBeCloseTo(100000 - drawn, 2);
    expect(noteTexts(warnings).some((w) => w.includes("unmet"))).toBe(false);
  });

  it("handles zero withdrawal target", () => {
    const config = makeDecumulationConfig();
    const balances = makeAccountBalances();
    const { slots } = routeWithdrawalsWaterfall(0, config, balances);
    expect(slots.every((s) => s.withdrawal === 0)).toBe(true);
  });

  it.each([
    ["open: untaxed", false, 0],
    ["locked: ordinary income, booked as Traditional", true, 5000],
  ])("handles HSA as single_bucket, %s", (_label, hsaTaxed, traditional) => {
    const config = makeDecumulationConfig({
      withdrawalOrder: ["hsa"],
    });
    const balances = makeAccountBalances({ hsa: 10000 });
    const { slots } = routeWithdrawalsWaterfall(
      5000,
      config,
      balances,
      hsaTaxed,
    );
    const sHsa = slotFor(slots, "hsa")!;
    expect(sHsa.withdrawal).toBe(5000);
    expect(sHsa.traditionalWithdrawal).toBe(traditional);
    expect(sHsa.rothWithdrawal).toBe(0);
  });

  it("handles brokerage as overflow target (neither roth nor traditional)", () => {
    const config = makeDecumulationConfig({
      withdrawalOrder: ["brokerage"],
    });
    const balances = makeAccountBalances({ afterTax: 50000 });
    const { slots } = routeWithdrawalsWaterfall(10000, config, balances);
    const sBrok = slotFor(slots, "brokerage")!;
    expect(sBrok.withdrawal).toBe(10000);
    expect(sBrok.traditionalWithdrawal).toBe(0);
    expect(sBrok.rothWithdrawal).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Percentage
// ---------------------------------------------------------------------------

describe("routeWithdrawalsPercentage", () => {
  it("splits withdrawal by configured percentages", () => {
    const config = makeDecumulationConfig({
      withdrawalSplits: {
        "401k": 0.4,
        "403b": 0,
        hsa: 0.1,
        ira: 0.2,
        brokerage: 0.3,
      },
    });
    const balances = makeAccountBalances({
      preTax: 500000,
      taxFree: 200000,
      hsa: 50000,
      afterTax: 300000,
      afterTaxBasis: 100000,
    });
    const { slots } = routeWithdrawalsPercentage(100000, config, balances);
    // 401k should get ~40% of 100000
    const s401k = slotFor(slots, "401k")!;
    expect(s401k.withdrawal).toBeCloseTo(40000, -2);
    const sBrok = slotFor(slots, "brokerage")!;
    expect(sBrok.withdrawal).toBeCloseTo(30000, -2);
  });

  it("redistributes excess from empty accounts", () => {
    const config = makeDecumulationConfig({
      withdrawalSplits: {
        "401k": 0.5,
        "403b": 0,
        hsa: 0.5,
        ira: 0,
        brokerage: 0,
      },
    });
    const balances = makeAccountBalances({
      preTax: 500000,
      taxFree: 200000,
      hsa: 5000,
      afterTax: 0,
      afterTaxBasis: 0,
    });
    const { slots } = routeWithdrawalsPercentage(100000, config, balances);
    const sHsa = slotFor(slots, "hsa")!;
    // HSA only has 5000, so it can't provide 50000
    expect(sHsa.withdrawal).toBeLessThanOrEqual(5000);
    // Total withdrawn should still be close to 100000 (redistributed to 401k)
    const totalWithdrawn = slots.reduce((s, sl) => s + sl.withdrawal, 0);
    expect(totalWithdrawn).toBeCloseTo(100000, -2);
  });

  it("returns what it couldn't draw as a number, with no sentence about it", () => {
    const config = makeDecumulationConfig({
      withdrawalSplits: {
        "401k": 1.0,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
    });
    const balances = makeAccountBalances({
      preTax: 1000,
      taxFree: 0,
      hsa: 0,
      afterTax: 0,
      afterTaxBasis: 0,
    });
    const { warnings, unmetNeed, slots } = routeWithdrawalsPercentage(
      100000,
      config,
      balances,
    );
    // What it couldn't draw is a number; the year words it from its own unmetNeed.
    const drawn = slots.reduce((s, sl) => s + sl.withdrawal, 0);
    expect(unmetNeed).toBeCloseTo(100000 - drawn, 2);
    expect(noteTexts(warnings).some((w) => w.includes("unmet"))).toBe(false);
  });

  it("respects account caps in percentage mode", () => {
    const config = makeDecumulationConfig({
      withdrawalSplits: {
        "401k": 1.0,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
      withdrawalAccountCaps: {
        "401k": 5000,
        "403b": null,
        ira: null,
        hsa: null,
        brokerage: null,
      },
    });
    const balances = makeAccountBalances({ preTax: 500000 });
    const { slots } = routeWithdrawalsPercentage(50000, config, balances);
    const s401k = slotFor(slots, "401k")!;
    expect(s401k.withdrawal).toBeLessThanOrEqual(5000);
  });

  it("a capped account's cut-off share goes to the others, or shows as unmet", () => {
    const config = makeDecumulationConfig({
      withdrawalSplits: {
        "401k": 0.5,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0.5,
      },
      withdrawalAccountCaps: {
        "401k": 20000,
        "403b": null,
        ira: null,
        hsa: null,
        brokerage: null,
      },
    });
    const balances = makeAccountBalances({
      preTax: 500000,
      afterTax: 900000,
      afterTaxBasis: 400000,
      hsa: 50000,
    });
    const result = routeWithdrawalsPercentage(100000, config, balances);
    const total = result.slots.reduce((t, sl) => t + sl.withdrawal, 0);
    expect(slotFor(result.slots, "401k")!.withdrawal).toBeLessThanOrEqual(
      20000,
    );
    expect(total).toBeCloseTo(100000, 2);
    expect(result.unmetNeed).toBeUndefined();
  });

  it("draws the target to the cent: the split and the brokerage's cut-off share don't round up", () => {
    // 17,644.03 at .5/.3/.2 is 8,822.015 + 5,293.209 + 3,528.806, and the
    // brokerage's cut-off 2,680.84 at .625/.375 is 1,675.525 + 1,005.315.
    const config = makeDecumulationConfig({
      withdrawalSplits: {
        "401k": 0.5,
        "403b": 0,
        hsa: 0,
        ira: 0.3,
        brokerage: 0.2,
      },
    });
    const balances = makeAccountBalances({
      afterTax: 847.97,
      afterTaxBasis: 847.97,
    });
    const { slots, unmetNeed } = routeWithdrawalsPercentage(
      17644.03,
      config,
      balances,
    );
    const cents = slots.reduce(
      (t, sl) => t + Math.round(sl.withdrawal * 100),
      0,
    );
    expect(cents).toBe(1764403);
    expect(slotFor(slots, "brokerage")!.withdrawal).toBe(847.97);
    expect(unmetNeed).toBeUndefined();
  });
});
