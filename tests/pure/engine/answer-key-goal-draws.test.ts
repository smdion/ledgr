/**
 * Answer key, brokerage draws for goals and planned withdrawals: a goal draw's
 * tax, a planned withdrawal, a working year's sale, and a savings goal and a
 * planned withdrawal in a retirement year. The household is in
 * `answer-key-behaviors.test.ts`'s docblock. The D12.8 case reads year 1 (2027),
 * clear of year 0's share.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { calculateBrokerageGoals } from "@/lib/pure/savings/brokerage-goals";
import { acct, household } from "../fixtures/two-person-household";
import {
  IRA,
  retiredRow,
  taxRates,
  WORKING,
  workingRow,
  years,
} from "./answer-key-behaviors-helpers";

describe("answer key: a goal draw's tax (decision D12.8)", () => {
  // Ann works until 2035; a Portfolio brokerage of 100,000 with basis
  // 50,000 (half of any sale is gain) funds a 10,000 goal in 2027, gains
  // at the fixture's flat 15%. D12.8: the draw is grossed up from the same
  // brokerage so the goal gets its 10,000 after tax: 10,000 ÷ (1 − 0.5 ×
  // 0.15) = 10,810.81, its tax 10,810.81 × 0.5 × 0.15 = 810.81, and the
  // brokerage ends 2027 at 89,189.19.
  it("engine/D12.8 [ENG-14] a goal draw is grossed up for its tax from the same brokerage", () => {
    const brokerage = {
      ...acct("Ann brokerage", "brokerage", 100_000, 1, "afterTax"),
      parentCategory: "Portfolio",
      startingBasis: 50_000,
    };
    const y = workingRow(
      years(
        {
          ...WORKING,
          brokerageGoals: [
            {
              id: 1,
              name: "Car",
              targetAmount: 10_000,
              targetYear: 2027,
              priority: 1,
            },
          ],
        },
        [acct("Roth IRA", "ira", 1_000_000, 1, "taxFree"), brokerage],
      ),
      2027,
    );
    cents(
      {
        brokerage: y.balanceByTaxType.afterTax,
        taxCost: y.brokerageGoalWithdrawals[0]!.taxCost,
      },
      { brokerage: 89_189.19, taxCost: 810.81 },
    );
  });
});

describe("answer key: a planned brokerage withdrawal", () => {
  // The owner's rule: a planned withdrawal leaves the Portfolio brokerage
  // that year with its gain's tax, as a goal draw does. The brokerage above
  // gives 10,000: half is basis (5,000), half gain (5,000), its tax 5,000 ×
  // 0.15 = 750, and the brokerage ends 2027 at 90,000 with basis 45,000.
  it("engine/BW1 [ENG-14] a planned withdrawal leaves the brokerage with its gain's tax", () => {
    const brokerage = {
      ...acct("Ann brokerage", "brokerage", 100_000, 1, "afterTax"),
      parentCategory: "Portfolio",
      startingBasis: 50_000,
    };
    const y = workingRow(
      years(
        {
          ...WORKING,
          brokerageWithdrawals: [{ id: "roof", year: 2027, amount: 10_000 }],
        },
        [acct("Roth IRA", "ira", 1_000_000, 1, "taxFree"), brokerage],
      ),
      2027,
    );
    const drawn = y.brokerageWithdrawals![0]!;
    cents(
      {
        brokerage: y.balanceByTaxType.afterTax,
        basis: y.balanceByTaxType.afterTaxBasis,
        amount: drawn.amount,
        gain: drawn.gainsPortion,
        taxCost: drawn.taxCost,
      },
      {
        brokerage: 90_000,
        basis: 45_000,
        amount: 10_000,
        gain: 5_000,
        taxCost: 750,
      },
    );
  });
});

describe("answer key: a working year's sale taxed at that year's rate (IRC § 1(h), § 1411)", () => {
  // Married filing jointly, no inflation, 2026 tax data: the 0% gains bracket ends at 98,900 of
  // taxable income and the 15% at 613,700, and the NIIT is 3.8% of the lesser of the gains and
  // MAGI over 250,000. Wages of 245,000 or 260,000 less any deduction sit in the 15% band.
  const brokerage = {
    ...acct("Ann brokerage", "brokerage", 100_000, 1, "afterTax"),
    parentCategory: "Portfolio",
    startingBasis: 50_000,
  };
  const accounts = () => [
    acct("Roth IRA", "ira", 1_000_000, 1, "taxFree"),
    brokerage,
  ];
  const car = {
    id: 1,
    name: "Car",
    targetAmount: 10_000,
    targetYear: 2027,
    priority: 1,
  };

  // Wages 260,000: a 10,000 goal's gain at 15% plus 3.8% (MAGI is past 250,000 by more than the
  // gain): the sale S nets 10,000 when S − 0.188 × S ÷ 2 ≥ 10,000. S = 11,037.52, gain 5,518.76,
  // tax 827.814 + 209.71 = 1,037.52; the brokerage ends 2027 at 88,962.48.
  it("engine/GL1 [ENG-14] MFJ $260,000 wages: a $10,000 goal sells $11,037.52", () => {
    const y = workingRow(
      years(
        { ...WORKING, currentSalary: 260_000, brokerageGoals: [car] },
        accounts(),
      ),
      2027,
    );
    const drawn = y.brokerageGoalWithdrawals[0]!;
    cents(
      {
        brokerage: y.balanceByTaxType.afterTax,
        amount: drawn.amount,
        taxCost: drawn.taxCost,
      },
      { brokerage: 88_962.48, amount: 11_037.52, taxCost: 1_037.52 },
    );
  });

  // Wages 245,000, two planned 10,000 sales, each half gain (5,000). The first lifts MAGI to
  // 250,000, so it pays 15% only: 750. The second stacks on it: MAGI 255,000, so 15% plus 3.8% of
  // 5,000: 940.
  it("engine/GL2 [ENG-14] a second sale in the year stacks on the first", () => {
    const y = workingRow(
      years(
        {
          ...WORKING,
          currentSalary: 245_000,
          brokerageWithdrawals: [
            { id: "roof", year: 2027, amount: 10_000 },
            { id: "deck", year: 2027, amount: 10_000 },
          ],
        },
        accounts(),
      ),
      2027,
    );
    const [roof, deck] = y.brokerageWithdrawals!;
    cents(
      { roof: roof!.taxCost, deck: deck!.taxCost },
      { roof: 750, deck: 940 },
    );
  });

  // The plan's first year, worked: both are 65+, wages 148,000, a basic deduction of 38,000, and a
  // senior deduction S = 12,000 − 12% × (MAGI − 150,000) on the year's own MAGI, 148,000 + the gain
  // G (IRC 151(d)(5)(C)): S = 12,240 − 0.12G. The gain past 98,900 of taxable income pays 15%:
  // 0.15 × (148,000 + G − 38,000 − S − 98,900) = 0.168G − 171. The sale 2G nets 10,000: 1.832G =
  // 9,829, G = 5,365.17, tax 730.35 (the whole 12,000 would make it 664.86; none, 810.81).
  it("engine/SR-working-sale [TAX-22] a working first year's sale reads the senior deduction on its own MAGI: tax 730.35", () => {
    const y = workingRow(
      years(
        {
          ...WORKING,
          currentSalary: 148_000,
          brokerageGoals: [{ ...car, targetYear: 2026 }],
        },
        accounts(),
        taxRates({
          standardDeduction: 38_000,
          additionalStdDeduction65PerSenior: 0,
          obbbaSeniorDeductionPerPerson: 6_000,
          obbbaSeniorPhaseoutStart: 150_000,
          obbbaSeniorPhaseoutRate: 0.06,
          obbbaSeniorSunsetYear: 2028,
        }),
      ),
      2026,
    );
    const drawn = y.brokerageGoalWithdrawals[0]!;
    cents(
      { amount: drawn.amount, taxCost: drawn.taxCost },
      { amount: 10_730.35, taxCost: 730.35 },
      0.02,
    );
  });
});

describe("answer key: a savings goal in a retirement year (owner, Q-V0114-LATE)", () => {
  // A goal whose year is a retirement year is drawn from the Portfolio brokerages in that year,
  // its gain stacked on the year's income (IRC § 1(h)); Retirement money never pays for it. The
  // Portfolio brokerage holds `balance` with half of it basis, so half of any sale is gain.
  // Returns are 0%, so balances read straight. The fixture has no ordinary brackets or deduction:
  // a Traditional draw is taxed at the flat 20%, and all of it is the year's ordinary taxable income.
  const brokerage = (balance = 100_000) => ({
    ...acct("Ann brokerage", "brokerage", balance, 1, "afterTax"),
    parentCategory: "Portfolio",
    startingBasis: balance / 2,
  });
  const boat = (targetYear: number) => ({
    id: 1,
    name: "Boat",
    targetAmount: 10_000,
    targetYear,
    priority: 1,
  });
  const ira = () => acct("Traditional IRA", "ira", 2_000_000, 1);
  const run = (
    overrides: Parameters<typeof household>[1],
    accounts: ReturnType<typeof IRA>,
  ) => years({ decumulationAnnualExpenses: 100_000, ...overrides }, accounts);
  /** Year `year`'s goal draw, and what it took from the Portfolio brokerage and the Retirement
   *  money: each at the year's end against the same household with no goal. */
  const drawn = (
    overrides: Parameters<typeof household>[1],
    accounts: () => ReturnType<typeof IRA>,
    year: number,
  ) => {
    const ys = run({ ...overrides, brokerageGoals: [boat(year)] }, accounts());
    const y = retiredRow(ys, year);
    const without = retiredRow(run(overrides, accounts()), year);
    const draw = y.brokerageGoalWithdrawals?.[0];
    const fell = (read: (row: typeof y) => number) => read(without) - read(y);
    return {
      figures: {
        amount: draw?.amount ?? 0,
        taxCost: draw?.taxCost ?? 0,
        brokerage: fell((row) => row.balanceByTaxType.afterTax),
        retirement: fell((row) => row.retirementBalance),
      },
      ys,
      warnings: y.warnings,
    };
  };

  // Ann works until 2028; Roth money pays for her retirement, so 2028 has no taxable income and
  // the 5,000 gain sits in the 0% bracket: the goal sells 10,000 with no tax. Before, the goal
  // wasn't drawn.
  it("engine/GL3 [ENG-14] a goal in the first retirement year is drawn from the Portfolio brokerage", () => {
    const accounts = () => [
      acct("Roth IRA", "ira", 1_000_000, 1, "taxFree"),
      brokerage(),
    ];
    const working = { ...WORKING, withdrawalsStartYear: 2028 };
    cents(drawn(working, accounts, 2028).figures, {
      amount: 10_000,
      taxCost: 0,
      brokerage: 10_000,
      retirement: 0,
    });
  });

  // Ann and Bo retired in 2013, with 2,000,000 in a Traditional IRA, and spend 100,000 a year.
  // The year's draw is 100,000 ÷ 0.8 = 125,000 (above its RMD, 1,895,833.34 ÷ 23.2 = 81,716.95).
  // That ordinary income is above the 0% gains ceiling (98,900 MFJ, 49,450 single), and with the
  // gain its MAGI stays under the NIIT threshold (250,000 MFJ, 200,000 single). So every gain
  // dollar pays 15%: the goal sells 10,000 ÷ (1 − 0.5 × 15%) = 10,810.81, its tax 810.81. Year 0
  // draws 83,333.33 ÷ 0.8 = 104,166.66, also above 98,900. No Retirement money moves.
  const taxed = {
    amount: 10_810.81,
    taxCost: 810.81,
    brokerage: 10_810.81,
    retirement: 0,
  };
  const accounts = () => [ira(), brokerage()];
  it("engine/GL4 [ENG-14] MFJ: a goal in a later retirement year pays the year's 15%", () => {
    cents(drawn({}, accounts, 2027).figures, taxed);
  });

  // The Brokerage page reads the same draw: funded, nothing short, and drawn from 2026's
  // year-end 100,000 (a retirement year draws before its growth).
  it("engine/GL9 [ENG-14] the Brokerage page shows the retirement-year goal funded", () => {
    const [status] = calculateBrokerageGoals({
      goals: [boat(2027)],
      engineYears: drawn({}, accounts, 2027).ys,
    }).goals;
    expect(status).toMatchObject({ funded: true, shortfall: 0 });
    cents(
      {
        projectedBalance: status!.projectedBalance,
        taxCost: status!.taxCost,
      },
      { projectedBalance: 100_000, taxCost: 810.81 },
    );
  });

  it("engine/GL5 [ENG-14] single: a goal in a later retirement year pays the year's 15%", () => {
    cents(drawn({ filingStatus: "Single" }, accounts, 2027).figures, taxed);
  });

  // Year 0 of a retired household spends 10 months, but the goal is drawn whole, as above.
  it("engine/GL6 [ENG-14] a goal in a retired household's year 0 is drawn whole", () => {
    cents(drawn({}, accounts, 2026).figures, taxed);
  });

  // A brokerage of 6,000 (basis 3,000) can't cover the goal: it sells all 6,000, gain 3,000, tax
  // 450, so the goal gets 5,550 and warns. No Retirement money moves.
  it("engine/GL7 [ENG-14] too little Portfolio money: the goal draws what it holds, never Retirement money", () => {
    const short = drawn({}, () => [ira(), brokerage(6_000)], 2027);
    cents(short.figures, {
      amount: 6_000,
      taxCost: 450,
      brokerage: 6_000,
      retirement: 0,
    });
    expect(short.warnings).toContainEqual({
      kind: "brokerage-goal-short",
      goal: "Boat",
      partFunded: true,
    });
  });

  // The same couple spending 40,000: the year's draw is its RMD, Pub 590-B Table II (Bo is over
  // 10 years younger). Year 0 draws 2,000,000 ÷ 24.1 = 82,987.55, so 2027's is 1,917,012.45 ÷
  // 23.2 = 82,629.85. Ordinary income plus the 5,000 gain is 87,629.85, under the 98,900 MFJ
  // ceiling, so the gain pays 0%: the goal sells 10,000 with no tax.
  it("engine/GL10 [ENG-14] MFJ: a gain under the 0% ceiling pays no tax", () => {
    const low = drawn({ decumulationAnnualExpenses: 40_000 }, accounts, 2027);
    cents(low.figures, {
      amount: 10_000,
      taxCost: 0,
      brokerage: 10_000,
      retirement: 0,
    });
  });

  // The couple of GL4 plans a 10,000 withdrawal in 2027. It sells 10,000 and no more: 5,000 of
  // gain at the year's 15% is 750 of tax, reported and never taken. Ann's brokerage falls by
  // 10,000 and no Retirement money moves.
  const roof = { id: "roof", year: 2027, amount: 10_000 };
  const withRoof = (held: number, year = 2027) => {
    const parts = () => [ira(), brokerage(held)];
    const brokerageWithdrawals = [{ ...roof, year }];
    const y = retiredRow(run({ brokerageWithdrawals }, parts()), year);
    const without = retiredRow(run({}, parts()), year);
    const { amount, requested, taxCost } = y.brokerageWithdrawals![0]!;
    return {
      amount,
      requested,
      taxCost,
      brokerage:
        without.balanceByTaxType.afterTax - y.balanceByTaxType.afterTax,
      retirement: without.retirementBalance - y.retirementBalance,
    };
  };
  it("engine/BW2 [ENG-14] a planned withdrawal in a retirement year leaves the brokerage, its gain taxed at 15%", () => {
    cents(withRoof(100_000), {
      amount: 10_000,
      requested: 10_000,
      taxCost: 750,
      brokerage: 10_000,
      retirement: 0,
    });
  });

  // Year 0 spends 10 months, but the withdrawal is drawn whole. Its ordinary income is 104,166.66
  // (GL6), above the 98,900 ceiling, so its 5,000 of gain pays 750 too.
  it("engine/BW5 [ENG-14] a planned withdrawal in a retired household's year 0 is drawn whole", () => {
    cents(withRoof(100_000, 2026), {
      amount: 10_000,
      requested: 10_000,
      taxCost: 750,
      brokerage: 10_000,
      retirement: 0,
    });
  });

  // A brokerage of 6,000 (basis 3,000) gives all 6,000 of the 10,000: gain 3,000, tax 450.
  it("engine/BW3 [ENG-14] too little Portfolio money: a retirement year's planned withdrawal takes 6,000 of 10,000", () => {
    cents(withRoof(6_000), {
      amount: 6_000,
      requested: 10_000,
      taxCost: 450,
      brokerage: 6_000,
      retirement: 0,
    });
  });

  // Both in 2027, from 15,000 (basis 7,500): the planned 10,000 goes first and leaves 5,000 for
  // the boat, half of it gain: tax 375. No Retirement money moves.
  it("engine/BW4 [ENG-14] a retirement year draws its planned withdrawal before its goal", () => {
    const both = drawn(
      { brokerageWithdrawals: [roof] },
      () => [ira(), brokerage(15_000)],
      2027,
    );
    const goal = retiredRow(both.ys, 2027).brokerageGoalWithdrawals![0]!;
    cents(
      {
        goal: goal.amount,
        goalTax: goal.taxCost,
        retirement: both.figures.retirement,
      },
      { goal: 5_000, goalTax: 375, retirement: 0 },
    );
    // The page reads the goal's balance after the planned withdrawal: 5,000.
    const [status] = calculateBrokerageGoals({
      goals: [boat(2027)],
      engineYears: both.ys,
    }).goals;
    cents(status!.projectedBalance, 5_000);
  });

  // No brokerage: the goal draws nothing and warns; no balance moves.
  it("engine/GL8 [ENG-14] no brokerage: the goal draws nothing and warns", () => {
    const none = drawn({}, () => [ira()], 2027);
    cents(none.figures, { amount: 0, taxCost: 0, brokerage: 0, retirement: 0 });
    expect(none.warnings).toContainEqual({
      kind: "brokerage-goal-short",
      goal: "Boat",
      partFunded: false,
    });
  });
});
