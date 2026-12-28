/**
 * One-time expenses (`ProjectionInput.oneTimeExpenses`): after-tax money a year pays on top of its
 * spending, drawn from retirement money. Fictional households; see one-time-expenses.ts.
 */
import { assert, describe, expect, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import {
  NO_EXPENSE,
  oneTimeExpenseDraw,
} from "@/lib/pure/engine/one-time-expenses";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { acct, household } from "../fixtures/two-person-household";
import { engineHousehold } from "../../fixtures/answer-key-household";
import {
  annRoth,
  couple,
  portfolioRoth,
  portfolioSavingSpecs,
} from "../fixtures/gap-year-couple";
import { noteTexts } from "../../helpers/note-texts";

const rowOf = (input: ProjectionInput, y: number) =>
  calculateProjection(input).projectionByYear.find((r) => r.year === y)!;
const working = (input: ProjectionInput, y: number) => {
  const row = rowOf(input, y);
  assert(row.phase === "accumulation");
  return row;
};
const retired = (input: ProjectionInput, y: number) => {
  const row = rowOf(input, y);
  assert(row.phase === "decumulation");
  return row;
};
const house = (year: number, amount = 25000) => [
  { year, amount, label: "House" },
];

describe("a working year's one-time expense", () => {
  // Ann and Bo both work in 2029 (couple()). Ann's Roth IRA is all her contributions and Bo's
  // brokerage is all basis, so a draw from either owes no tax or penalty: the draw is the
  // expense, $25,000. It comes out before the year's 5% growth, so the year ends
  // $25,000 × 1.05 = $26,250 lower. Worked by hand (independent).
  it("is drawn from retirement money before growth, at no tax from untaxed money", () => {
    const without = working(couple(), 2029);
    const withExpense = working(couple({ oneTimeExpenses: house(2029) }), 2029);
    expect(withExpense.oneTimeExpense).toEqual({
      need: 25000,
      withdrawal: 25000,
      taxCost: 0,
      unmetNeed: 0,
      fromSocialSecurity: 0,
    });
    expect(withExpense.gapDraw).toBeUndefined();
    expect(
      without.retirementBalance - withExpense.retirementBalance,
    ).toBeCloseTo(26250, 2);
    // The year before is untouched.
    expect(
      working(couple({ oneTimeExpenses: house(2029) }), 2028).retirementBalance,
    ).toBe(working(couple(), 2028).retirementBalance);
  });

  it("a year with none carries no one-time expense", () => {
    expect(
      working(couple({ oneTimeExpenses: house(2029) }), 2030).oneTimeExpense,
    ).toBeUndefined();
  });

  it("money locked until 59½ pays it when nothing else can, its tax and 10% on top", () => {
    const locked = couple({ oneTimeExpenses: house(2028) }, [
      acct("Ann 401k", "401k", 400000, 1),
    ]);
    const { oneTimeExpense } = working(locked, 2028);
    expect(oneTimeExpense?.unmetNeed).toBe(0);
    expect(oneTimeExpense!.withdrawal - oneTimeExpense!.taxCost).toBeCloseTo(
      25000,
      0,
    );
    expect(oneTimeExpense!.taxCost).toBeGreaterThan(
      0.1 * oneTimeExpense!.withdrawal,
    );
  });

  it("an expense past every account is an unmet need that fails the plan", () => {
    const short = couple({ oneTimeExpenses: house(2028) }, [
      acct("Ann 401k", "401k", 1000, 1),
    ]);
    expect(working(short, 2028).oneTimeExpense?.unmetNeed).toBeGreaterThan(0);
    const outcome = assessPlan(calculateProjection(short));
    expect(outcome.succeeded).toBe(false);
    expect(outcome.failureYear).toBe(2028);
    expect(outcome.failureReason).toBe("shortfall");
  });
});

describe("a gap year's one-time expense", () => {
  // The gap-year Portfolio saving case (gap-year-draw.test.ts): Bo's pay leaves $13,410 after
  // $30,000 spending, over his $6,000 saving. A $10,000 expense is drawn, not taken from the
  // saving.
  const run = (oneTimeExpenses?: ProjectionInput["oneTimeExpenses"]) =>
    working(
      couple(
        {
          contributionSpecs: portfolioSavingSpecs,
          annualExpenses: 30000,
          ...(oneTimeExpenses ? { oneTimeExpenses } : {}),
        },
        [
          annRoth(),
          acct("Bo Brokerage", "brokerage", 400000, 2, "afterTax"),
          portfolioRoth,
        ],
      ),
      2031,
    );

  it("keeps the year's Portfolio saving and its spending need", () => {
    const without = run();
    const withExpense = run(house(2031, 10000));
    const saved = (row: typeof without) =>
      row.individualAccountBalances.find((a) => a.name === "Bo Portfolio Roth")
        ?.contribution;
    expect(saved(withExpense)).toBe(6000);
    expect(withExpense.totalEmployee).toBe(without.totalEmployee);
    expect(
      noteTexts(withExpense.warnings).some((w) =>
        w.includes("Portfolio saving"),
      ),
    ).toBe(false);
    expect(withExpense.gapDraw?.need).toBe(without.gapDraw?.need);
    expect(withExpense.gapDraw?.withdrawal).toBe(without.gapDraw?.withdrawal);
    expect(withExpense.oneTimeExpense).toEqual({
      need: 10000,
      withdrawal: 10000,
      taxCost: 0,
      unmetNeed: 0,
      fromSocialSecurity: 0,
    });
  });

  it("is paid when the household doesn't draw in gap years; only the spending is cut", () => {
    const input = couple({
      gapYearDraws: false,
      oneTimeExpenses: house(2031, 10000),
    });
    const row = working(input, 2031);
    assert(row.gapDraw);
    expect(row.gapDraw.withdrawal).toBe(0);
    expect(row.gapDraw.unmetNeed).toBe(0);
    expect(row.gapDraw.spendingCut).toBe(row.gapDraw.need);
    expect(row.oneTimeExpense).toEqual({
      need: 10000,
      withdrawal: 10000,
      taxCost: 0,
      unmetNeed: 0,
      fromSocialSecurity: 0,
    });
    expect(assessPlan(calculateProjection(input)).succeeded).toBe(true);
  });
});

it("in a working year whose RMD forces out more than the draw asked, the expense's tax is its own withdrawal's part", () => {
  // Single, born 1953, works to 2030 on $100,000; a $265,000 Traditional IRA owes a $10,000
  // RMD in 2026, taxed $2,200 at 22% on top of the pay. A $1,000 expense asks for
  // 1,000 ÷ (1 − 0.22) = $1,282.05; the RMD forces out $10,000. The rest and its tax stay the
  // year's: the expense's tax is 2,200 × 1,282.05 / 10,000 = $282.05, not all $2,200.
  const input = {
    ...engineHousehold({
      status: "Single",
      people: [{ birthYear: 1953, job: { salary: 100_000, lastYear: 2030 } }],
      traditionalIra: 265_000,
      spending: 30_000,
      endYear: 2032,
    }),
    oneTimeExpenses: [{ year: 2026, amount: 1000 }],
  };
  expect(working(input, 2026).oneTimeExpense).toEqual({
    need: 1000,
    withdrawal: 1282.05,
    taxCost: 282.05,
    unmetNeed: 0,
    fromSocialSecurity: 0,
  });
});

it("a retirement year charges a one-time expense, and only that year's recurring figures stay", () => {
  // Ann is retired (household()). The year before is the same run; the purchase's year keeps its
  // own target, need and spending, and draws more.
  const accounts = [acct("Ann IRA", "ira", 900000, 1)];
  const input = household(accounts, { oneTimeExpenses: house(2027, 15000) });
  expect(rowOf(input, 2026)).toEqual(rowOf(household(accounts), 2026));
  const without = retired(household(accounts), 2027);
  const row = retired(input, 2027);
  expect(row.oneTimeExpense).toMatchObject({ need: 15000, unmetNeed: 0 });
  expect(row.targetWithdrawal).toBe(without.targetWithdrawal);
  expect(row.afterTaxNeed).toBe(without.afterTaxNeed);
  expect(row.spending).toBeCloseTo(without.spending, 1);
  expect(row.retirementBalance).toBeLessThan(without.retirementBalance - 15000);
  expect(calculateProjection(input).unchargedOneTimeExpenses).toBeUndefined();
});

describe("the expense's part of a year's draw", () => {
  // Spending of $30,000 asks for $34,000 alone; with a $10,000 expense the draw asks $47,500.
  const spending = { targetWithdrawal: 34000, delivered: 30000 };

  it("is what the draw asks beyond the spending's own withdrawal, and that part's cost", () => {
    // 47,500 − 34,000 = 13,500 withdrawn for 10,000 delivered: 3,500 of cost.
    expect(
      oneTimeExpenseDraw(10000, {
        spending,
        targetWithdrawal: 47500,
        withdrawal: 47500,
        delivered: 40000,
      }),
    ).toEqual({
      ...NO_EXPENSE,
      need: 10000,
      withdrawal: 13500,
      taxCost: 3500,
    });
  });

  it("leaves an RMD's forced excess to the year", () => {
    // The RMD forced $60,000 out: the $12,500 past the $47,500 asked isn't the expense's.
    expect(
      oneTimeExpenseDraw(10000, {
        spending,
        targetWithdrawal: 47500,
        withdrawal: 60000,
        delivered: 49000,
      }),
    ).toEqual({
      ...NO_EXPENSE,
      need: 10000,
      withdrawal: 13500,
      taxCost: 3500,
    });
  });

  it("is paid after the year's spending", () => {
    // $36,000 came out and delivered $31,500: $30,000 is the spending's, $1,500 the expense's.
    expect(
      oneTimeExpenseDraw(10000, {
        spending,
        targetWithdrawal: 36000,
        withdrawal: 36000,
        delivered: 31500,
      }),
    ).toEqual({
      need: 10000,
      withdrawal: 2000,
      taxCost: 500,
      unmetNeed: 8500,
      fromSocialSecurity: 0,
    });
  });

  it("a draw short of the spending pays none of it", () => {
    expect(
      oneTimeExpenseDraw(10000, {
        spending: { targetWithdrawal: 4000, delivered: 30000 },
        targetWithdrawal: 4000,
        withdrawal: 4000,
        delivered: 4000,
      }),
    ).toEqual({ ...NO_EXPENSE, need: 10000, unmetNeed: 10000 });
  });

  it("an empty draw pays none of it", () => {
    expect(
      oneTimeExpenseDraw(10000, {
        spending: { targetWithdrawal: 0, delivered: 0 },
        targetWithdrawal: 0,
        withdrawal: 0,
        delivered: 0,
      }),
    ).toEqual({ ...NO_EXPENSE, need: 10000, unmetNeed: 10000 });
  });
});

it("a one-time expense dated outside the projection isn't charged, and the run names it", () => {
  const result = calculateProjection(
    couple({ oneTimeExpenses: [{ year: 2099, amount: 5000 }] }),
  );
  expect(result.projectionByYear.some((r) => r.oneTimeExpense)).toBe(false);
  expect(result.unchargedOneTimeExpenses).toEqual([
    { year: 2099, amount: 5000, reason: "outsideProjection" },
  ]);
});

it("a run with every one-time expense charged lists none uncharged", () => {
  const result = calculateProjection(couple({ oneTimeExpenses: house(2029) }));
  expect(result.unchargedOneTimeExpenses).toBeUndefined();
});
