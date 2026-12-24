/* eslint-disable no-restricted-syntax -- as unknown as casts build a minimal year and its settled flow without every unrelated engine field */
/**
 * A year's unmet need carries its dollars' basis (fictional years and an invented retiree): a
 * withdrawal-sized year's draw short of its amount is before tax; a need short of what the draw
 * delivered, or a due its money couldn't pay, is after tax.
 */
import { describe, it, expect } from "vitest";
import { fundingShortfallForYear } from "@/lib/pure/engine/projection-year-handlers/funding-shortfall";
import { unmetOnRow } from "@/lib/pure/engine/projection-year-handlers/shortfall-verdict";
import { withYearFunding } from "@/lib/pure/engine/projection-year-handlers/year-funding";
import { calculateProjection } from "@/lib/pure/engine";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types";
import { retiree } from "../../fixtures/answer-key-simulation";

type Args = Parameters<typeof fundingShortfallForYear>;

/** A year that drew 30,000 of which 3,000 was tax: 27,000 delivered, no expense, no IRMAA. */
function settled(portfolioWithdrawal: number | null, afterTaxNeed: number) {
  const thisYear = {
    ssIncome: 0,
    setup: { spendingShare: 1 },
    taxRates: { grossUpForTaxes: true },
  } as unknown as Args[1];
  const flow = {
    rmd: { totalWithdrawal: 30_000 },
    repriced: { taxCost: 3_000 },
    parts: { penaltyCost: 0, surplusCredit: () => 0 },
    need: { recurring: { afterTaxNeed }, oneTime: null, targetWithdrawal: 0 },
    route: { routedUnmetNeed: undefined },
  } as unknown as Args[2];
  const irmaa = { onTop: 0, atYearStart: false } as unknown as Args[3]["irmaa"];
  return fundingShortfallForYear({ portfolioWithdrawal }, thisYear, flow, {
    irmaa,
  });
}

describe("the unmet need's basis", () => {
  it("a withdrawal-sized year short of its amount is short before tax", () => {
    // 40,000 asked of the portfolio, 30,000 drawn: 10,000 before tax.
    expect(settled(40_000, 36_000).unmet).toEqual({
      unmetNeed: 10_000,
      unmetNeedBasis: "before_tax",
    });
  });

  it("a need-sized year short of its need is short after tax", () => {
    // 36,000 needed, 27,000 delivered: 9,000 after tax.
    expect(settled(null, 36_000).unmet).toEqual({
      unmetNeed: 9_000,
      unmetNeedBasis: "after_tax",
    });
  });

  it("a withdrawal-sized year whose draw was whole, or short by cents, is short after tax", () => {
    // What is left unmet is IRMAA or an expense, counted as due; cents of draw don't label it.
    expect(
      unmetOnRow(true, 5_000.01, { portfolioWithdrawal: 30_000 }, false),
    ).toEqual({ unmetNeed: 5_000.01, unmetNeedBasis: "after_tax" });
  });

  it("a draw short by cents is no before-tax gap", () => {
    // 30,000.01 asked, 30,000 drawn: the year is funded, under its floor.
    expect(settled(30_000.01, 27_000).unmet.unmetNeedBasis).toBeUndefined();
  });

  it("a funded year has no unmet need and no basis", () => {
    expect(settled(null, 27_000).unmet).toEqual({
      unmetNeed: undefined,
      unmetNeedBasis: undefined,
    });
  });

  it("a year whose money is gone is short its due after tax, whatever it held before", () => {
    const year = {
      retirementBalance: 0,
      shortfallMaterialityFloor: 50,
      afterTaxNeed: 0,
      budgetOnlyExpenses: 40_000,
      ssIncome: 0,
      totalWithdrawal: 0,
      amountFromBalance: true,
      unmetNeedMaterial: false,
      unmetNeedBasis: "before_tax",
    } as unknown as EngineDecumulationYear;
    const shortfall = {
      deliveredAfterTax: 0,
      irmaaPayment: { paid: 0, unpaid: 0 },
      expense: {
        need: 0,
        withdrawal: 0,
        taxCost: 0,
        unmetNeed: 0,
        fromSocialSecurity: 0,
        paidFromDraw: 0,
      },
      expenseAlone: false,
      strategyUnmet: false,
    };
    expect(withYearFunding(shortfall, year)).toMatchObject({
      unmetNeed: 40_000,
      unmetNeedBasis: "after_tax",
    });
  });

  // Invented retiree, 65 in 2026, no retirement money, a Retirement budget of 40,000, under
  // Constant Percentage: each year's budget is due after tax and unmet in full.
  it("each row's unmet need carries its basis", () => {
    const base = retiree({ start: 0, spend: 40_000, years: 2, inflation: 0 });
    const rows = calculateProjection({
      ...base,
      decumulationDefaults: {
        ...base.decumulationDefaults,
        withdrawalStrategy: "constant_percentage",
      },
    }).projectionByYear;
    expect(
      rows.map((y) =>
        y.phase === "decumulation" ? [y.unmetNeed, y.unmetNeedBasis] : null,
      ),
    ).toEqual([
      [40_000, "after_tax"],
      [40_000, "after_tax"],
    ]);
  });
});
