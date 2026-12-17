/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal decumulation rows without every unrelated engine field */
/**
 * A retirement year's funding facts (fictional year rows and an invented retiree): money gone,
 * the spending still due, and the row's unmet need for a year the strategy sized from the
 * balance.
 */
import { describe, it, expect } from "vitest";
import {
  dueAfterTax,
  moneyGone,
  stillDue,
  withYearFunding,
} from "@/lib/pure/engine/projection-year-handlers/year-funding";
import { calculateProjection } from "@/lib/pure/engine";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types";
import { retiree } from "../../fixtures/answer-key-simulation";

/** A year with a $40,000 budget, no Social Security and no money, drawing nothing. */
const year = (r: Partial<EngineDecumulationYear>) =>
  ({
    retirementBalance: 0,
    shortfallMaterialityFloor: 50,
    afterTaxNeed: 0,
    budgetOnlyExpenses: 40000,
    ssIncome: 0,
    totalWithdrawal: 0,
    amountFromBalance: true,
    unmetNeedMaterial: false,
    ...r,
  }) as unknown as EngineDecumulationYear;

const NOTHING_DELIVERED = { deliveredAfterTax: 0, irmaaPayment: { unpaid: 0 } };

describe("year funding facts", () => {
  it("money is gone below the year's materiality floor", () => {
    expect(moneyGone(year({ retirementBalance: 49 }))).toBe(true);
    expect(moneyGone(year({ retirementBalance: 50 }))).toBe(false);
  });

  it("a balance-sized year is due its budget less Social Security, not its derived need", () => {
    expect(dueAfterTax(year({ ssIncome: 12_000 }))).toBe(28_000);
    expect(stillDue(year({}))).toBe(true);
    // 40,000 − 39,990 = 10 due, under its floor: the larger of $50 and 1% of 10.
    expect(stillDue(year({ ssIncome: 39_990 }))).toBe(false);
    expect(stillDue(year({ ssIncome: 45_000 }))).toBe(false);
  });

  it("a need-sized year is due its after-tax need", () => {
    expect(stillDue(year({ amountFromBalance: false }))).toBe(false);
    expect(
      stillDue(year({ amountFromBalance: false, afterTaxNeed: 30_000 })),
    ).toBe(true);
  });
});

describe("the row's unmet need for a balance-sized year", () => {
  it("money gone, spending due and nothing drawn: the whole due is unmet", () => {
    expect(withYearFunding(NOTHING_DELIVERED, year({}))).toMatchObject({
      unmetNeed: 40_000,
      unmetNeedMaterial: true,
    });
  });

  it("IRMAA the year couldn't pay is unmet on top of the due", () => {
    expect(
      withYearFunding(
        { deliveredAfterTax: 0, irmaaPayment: { unpaid: 1_200 } },
        year({ ssIncome: 10_000 }),
      ),
    ).toMatchObject({ unmetNeed: 31_200, unmetNeedMaterial: true });
  });

  it("a year that drew, or kept money, or has nothing due keeps the engine's own figure", () => {
    for (const r of [
      { totalWithdrawal: 5_000 },
      { retirementBalance: 4_800 },
      { ssIncome: 45_000 },
      { amountFromBalance: false },
    ]) {
      const row = year(r);
      expect(withYearFunding(NOTHING_DELIVERED, row)).toBe(row);
    }
  });
});

// Invented retiree, 65 in 2026: no retirement money, a Retirement budget of 40,000, no
// inflation, Social Security $0, under Constant Percentage. 4% of a balance of 0 is 0, so the
// strategy's own need reads 0. Each year is due its budget less Social Security, 40,000, and
// nothing is drawn, so each is unmet in full.
describe("a balance-sized plan with no money: each year's budget is unmet", () => {
  it("the rows carry the unmet need the notices, the tooltips and the chart read", () => {
    const base = retiree({
      start: 0,
      spend: 40_000,
      years: 3,
      inflation: 0,
    });
    const rows = calculateProjection({
      ...base,
      decumulationDefaults: {
        ...base.decumulationDefaults,
        withdrawalStrategy: "constant_percentage",
      },
    }).projectionByYear;
    const unmet = (y: (typeof rows)[number]) =>
      y.phase === "decumulation"
        ? [y.year, y.unmetNeed, y.unmetNeedMaterial]
        : null;
    expect(rows.slice(0, 2).map(unmet)).toEqual([
      [2026, 40_000, true],
      [2027, 40_000, true],
    ]);
  });
});
