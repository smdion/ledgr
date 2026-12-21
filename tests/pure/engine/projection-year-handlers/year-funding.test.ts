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
import { retiree } from "../../../fixtures/answer-key-simulation";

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

const NO_EXPENSE = {
  need: 0,
  withdrawal: 0,
  taxCost: 0,
  unmetNeed: 0,
  fromSocialSecurity: 0,
  paidFromDraw: 0,
};
const NOTHING_DELIVERED = {
  deliveredAfterTax: 0,
  irmaaPayment: { paid: 0, unpaid: 0 },
  expense: NO_EXPENSE,
  expenseAlone: false,
  strategyUnmet: false,
};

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
        { ...NOTHING_DELIVERED, irmaaPayment: { paid: 0, unpaid: 1_200 } },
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

describe("a balance-sized year with its money gone and a one-time expense", () => {
  // The expense was all unmet when the draw was judged: nothing left the portfolio.
  const settled = (need: number, ssIncome: number) =>
    withYearFunding(
      {
        ...NOTHING_DELIVERED,
        expense: { ...NO_EXPENSE, need, unmetNeed: need },
        expenseAlone: true,
      },
      year({ ssIncome, spending: ssIncome, unmetNeedMaterial: true }),
    );

  it("Social Security that covers the budget and the expense funds the year", () => {
    // 55,000 − 40,000 of budget leaves 15,000 for a 10,000 expense: 45,000 is spent.
    expect(settled(10_000, 55_000)).toMatchObject({
      unmetNeedMaterial: false,
      spending: 45_000,
      oneTimeExpense: { unmetNeed: 0, fromSocialSecurity: 10_000 },
    });
  });

  it("Social Security past the budget pays part of it, and the rest fails the year alone", () => {
    // 45,000 − 40,000 pays 5,000 of 30,000: 25,000 is unmet, and the budget is spent.
    expect(settled(30_000, 45_000)).toMatchObject({
      unmetNeed: 25_000,
      unmetNeedMaterial: true,
      spending: 40_000,
      oneTimeExpense: {
        unmetNeed: 25_000,
        fromSocialSecurity: 5_000,
        aloneUnmet: true,
      },
    });
  });

  it("IRMAA the year paid can't pay the expense too", () => {
    // 50,000 − 2,000 of IRMAA − 40,000 of budget leaves 8,000 for 10,000: 2,000 is unmet.
    const row = withYearFunding(
      {
        ...NOTHING_DELIVERED,
        irmaaPayment: { paid: 2_000, unpaid: 0 },
        expense: { ...NO_EXPENSE, need: 10_000, unmetNeed: 10_000 },
        expenseAlone: true,
      },
      year({ ssIncome: 50_000, spending: 48_000, unmetNeedMaterial: true }),
    );
    expect(row).toMatchObject({
      unmetNeed: 2_000,
      unmetNeedMaterial: true,
      spending: 40_000,
      oneTimeExpense: { unmetNeed: 2_000, fromSocialSecurity: 8_000 },
    });
  });

  it("what the draw paid of the expense stays the expense's", () => {
    // An 8,890 balance at 10% tax: 250 drawn for spending delivers 225, and 8,640 for the expense
    // delivers 7,776 of 10,000. Social Security of 12,000 and that 225 leave 27,775 of a 40,000
    // budget unmet, with 2,224 of the expense: 29,999. Portfolio money could cover no more of it.
    const row = withYearFunding(
      {
        ...NOTHING_DELIVERED,
        deliveredAfterTax: 225,
        expenseAlone: true,
        expense: {
          need: 10_000,
          withdrawal: 8_640,
          taxCost: 864,
          unmetNeed: 2_224,
          fromSocialSecurity: 0,
          paidFromDraw: 7_776,
        },
      },
      year({
        ssIncome: 12_000,
        spending: 12_225,
        totalWithdrawal: 8_890,
        unmetNeedMaterial: true,
        nonRetirementShortfall: 50_000,
      }),
    );
    expect(row).toMatchObject({
      unmetNeed: 29_999,
      nonRetirementShortfall: 29_999,
      spending: 12_225,
      oneTimeExpense: {
        withdrawal: 8_640,
        taxCost: 864,
        unmetNeed: 2_224,
        fromSocialSecurity: 0,
      },
    });
  });

  it("IRMAA the expense had taken the money of is paid first", () => {
    // Social Security of 12,000 had all gone to a 12,000 expense. It pays the 2,000 of IRMAA,
    // and the other 10,000 is spent: 28,000 of budget and the whole expense are unmet.
    const row = withYearFunding(
      {
        ...NOTHING_DELIVERED,
        irmaaPayment: { paid: 0, unpaid: 2_000 },
        expense: { ...NO_EXPENSE, need: 12_000, fromSocialSecurity: 12_000 },
      },
      year({
        ssIncome: 12_000,
        spending: 12_000,
        unmetNeed: 2_000,
        unmetNeedMaterial: true,
      }),
    );
    expect(row).toMatchObject({
      unmetNeed: 40_000,
      spending: 10_000,
      oneTimeExpense: { unmetNeed: 12_000, fromSocialSecurity: 0 },
    });
  });

  it("IRMAA paid out of the budget is no shortfall, with an expense or without", () => {
    // Social Security of 41,000 covers the 40,000 budget but not the 2,000 charge beside it.
    const irmaaPayment = { paid: 2_000, unpaid: 0 };
    const gone = { ssIncome: 41_000, spending: 39_000 };
    const alone = withYearFunding(
      { ...NOTHING_DELIVERED, irmaaPayment },
      year(gone),
    );
    expect(alone.unmetNeedMaterial).toBe(false);
    const expense = { ...NO_EXPENSE, need: 5_000, unmetNeed: 5_000 };
    const row = withYearFunding(
      { ...NOTHING_DELIVERED, irmaaPayment, expense, expenseAlone: true },
      year({ ...gone, unmetNeedMaterial: true }),
    );
    expect(row).toMatchObject({
      unmetNeed: 5_000,
      spending: 39_000,
      oneTimeExpense: { unmetNeed: 5_000, aloneUnmet: true },
    });
  });

  it("a year whose income covers its budget and expense together is funded", () => {
    // A 50,000 balance, no tax: 2,000 drawn for spending, 48,000 for a 49,000 expense. With
    // Social Security of 39,000 the income is 89,000: the 40,000 budget and all of the expense.
    const row = withYearFunding(
      {
        ...NOTHING_DELIVERED,
        deliveredAfterTax: 2_000,
        expense: {
          ...NO_EXPENSE,
          need: 49_000,
          withdrawal: 48_000,
          unmetNeed: 1_000,
          paidFromDraw: 48_000,
        },
        expenseAlone: true,
      },
      year({
        ssIncome: 39_000,
        spending: 41_000,
        totalWithdrawal: 50_000,
        unmetNeed: 1_000,
        unmetNeedMaterial: true,
      }),
    );
    expect(row).toMatchObject({
      unmetNeedMaterial: false,
      spending: 40_000,
      oneTimeExpense: { unmetNeed: 0, fromSocialSecurity: 1_000 },
    });
  });

  it("more money never fails a year Social Security already covers", () => {
    // A 2,000 balance, no tax: 80 drawn for spending, 1,920 for a 10,000 expense. Social
    // Security of 55,000 is 15,000 past the budget, and pays the other 8,080.
    const row = withYearFunding(
      {
        ...NOTHING_DELIVERED,
        deliveredAfterTax: 80,
        expense: {
          ...NO_EXPENSE,
          need: 10_000,
          withdrawal: 1_920,
          unmetNeed: 8_080,
          paidFromDraw: 1_920,
        },
        expenseAlone: true,
      },
      year({
        ssIncome: 55_000,
        spending: 55_080,
        totalWithdrawal: 2_000,
        unmetNeedMaterial: true,
      }),
    );
    expect(row).toMatchObject({
      unmetNeedMaterial: false,
      spending: 47_000,
      oneTimeExpense: { unmetNeed: 0, fromSocialSecurity: 8_080 },
    });
  });

  it("an expense never funds a year whose spending already fell short of its strategy", () => {
    // The strategy's floor asked 36,000 of an empty balance: that and the 10,000 stay unmet,
    // though Social Security of 55,000 is past the 40,000 budget.
    const row = withYearFunding(
      {
        ...NOTHING_DELIVERED,
        strategyUnmet: true,
        expense: { ...NO_EXPENSE, need: 10_000, unmetNeed: 10_000 },
      },
      year({
        ssIncome: 55_000,
        spending: 55_000,
        unmetNeed: 46_000,
        unmetNeedMaterial: true,
      }),
    );
    expect(row).toMatchObject({ unmetNeed: 46_000, unmetNeedMaterial: true });
  });

  it("a year whose draw paid its spending and all of a large expense stays funded", () => {
    // 12,000 at 10% tax: 480 drawn for spending, over the 400 floor of a 40,000 budget, and
    // 11,520 for the expense, which delivers all 10,368 of it.
    const row = withYearFunding(
      {
        ...NOTHING_DELIVERED,
        deliveredAfterTax: 432,
        expense: {
          ...NO_EXPENSE,
          need: 10_368,
          withdrawal: 11_520,
          taxCost: 1_152,
          paidFromDraw: 10_368,
        },
      },
      year({ spending: 432, totalWithdrawal: 12_000 }),
    );
    expect(row).toMatchObject({
      unmetNeedMaterial: false,
      oneTimeExpense: { unmetNeed: 0 },
    });
  });

  it("a budget Social Security doesn't cover is unmet with all of the expense", () => {
    // 40,000 − 12,000 = 28,000 of budget and the 10,000 expense: 38,000 unmet.
    const row = settled(10_000, 12_000);
    expect(row).toMatchObject({ unmetNeed: 38_000, spending: 12_000 });
    expect(row.oneTimeExpense?.aloneUnmet).toBeUndefined();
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
