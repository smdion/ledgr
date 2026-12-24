/**
 * A retirement year's one-time expense as its stages settle it: the expense's part of the year as
 * drawn (`yearExpensePart`), and the year's shortfall judged with it (`judgeShortfall`). The
 * engine's own years are answer-keyed in `answer-key-retirement-purchase.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { yearExpensePart } from "@/lib/pure/engine/projection-year-handlers/expense-need";
import { judgeShortfall } from "@/lib/pure/engine/projection-year-handlers/shortfall-verdict";

describe("yearExpensePart", () => {
  it("a year with no expense has no part", () => {
    const part = yearExpensePart(
      { oneTime: null, targetWithdrawal: 40_000 } as never,
      { totalWithdrawal: 40_000, delivered: 36_000 },
    );
    expect(Object.values(part).every((amount) => amount === 0)).toBe(true);
  });

  it("Social Security pays first, and the draw pays the rest with its tax", () => {
    // 14,500 due: 10,000 from Social Security, and 5,000 drawn at 10% delivers the other 4,500.
    const need = {
      targetWithdrawal: 5_000,
      oneTime: {
        expense: 14_500,
        due: 4_500,
        fromSocialSecurity: 10_000,
        spending: { targetWithdrawal: 0, delivered: 0 },
      },
    };
    expect(
      yearExpensePart(need as never, {
        totalWithdrawal: 5_000,
        delivered: 4_500,
      }),
    ).toEqual({
      need: 14_500,
      withdrawal: 5_000,
      taxCost: 500,
      unmetNeed: 0,
      fromSocialSecurity: 10_000,
      paidFromDraw: 4_500,
    });
  });
});

describe("judgeShortfall", () => {
  it("a year within its floor is funded", () => {
    expect(
      judgeShortfall({ spending: 300, unpaid: 0, expense: 0 }, 0, 400),
    ).toEqual({
      fundingShortfall: 300,
      unmetNeedMaterial: false,
      netUnmetNeed: undefined,
      strategyUnmet: false,
      expenseAlone: false,
    });
  });

  it("a cost left unpaid by choice never hides an unmet expense", () => {
    // 4,000 of tax a no-gross-up household leaves spending short of, and 3,000 of the expense.
    expect(
      judgeShortfall(
        { spending: 4_000, unpaid: 0, expense: 3_000 },
        4_000,
        400,
      ),
    ).toEqual({
      fundingShortfall: 7_000,
      unmetNeedMaterial: true,
      netUnmetNeed: undefined,
      strategyUnmet: false,
      expenseAlone: true,
    });
  });

  it("unpaid IRMAA is spending's shortfall, not its draw's", () => {
    expect(
      judgeShortfall({ spending: 0, unpaid: 2_000, expense: 0 }, 0, 50),
    ).toMatchObject({
      unmetNeedMaterial: true,
      netUnmetNeed: 2_000,
      strategyUnmet: false,
      expenseAlone: false,
    });
  });

  it("a draw short of what spending asked fails on spending, with an expense or without", () => {
    expect(
      judgeShortfall({ spending: 36_000, unpaid: 0, expense: 10_000 }, 0, 360),
    ).toMatchObject({
      fundingShortfall: 46_000,
      netUnmetNeed: 36_000,
      strategyUnmet: true,
      expenseAlone: false,
    });
  });
});
