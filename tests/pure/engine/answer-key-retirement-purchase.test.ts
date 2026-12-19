/**
 * Answer key, a purchase's cash paid once in a retirement year. Each figure is
 * worked by hand beside it from the decided rule and the invented household;
 * none is read from `src/`.
 *
 * The rule: the purchase is after-tax money, so the draw pays its own tax too.
 * The year's spending is paid first. Social Security past spending pays the
 * purchase before retirement money does. The year's recurring figures (its
 * target withdrawal, need and spending) are the same with or without it.
 *
 * Every household is MFJ and starts 2026-01-01 unless a case says otherwise:
 * 0% return, 0% inflation, no standard deduction, and the brackets each case names.
 */
import { assert, describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  engineHousehold,
  type KeyHousehold,
} from "../../fixtures/answer-key-household";
import { calculateProjection } from "@/lib/pure/engine";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import { yearlyDraw } from "@/lib/pure/retirement/yearly-rate";
import { stabilityReading } from "@/lib/pure/simulation/stability-reading";
import type { ProjectionInput } from "@/lib/pure/engine/types";

const TOLERANCE = 0.02;
const couple = (
  birthYears: readonly [number, number],
  h: Omit<KeyHousehold, "status" | "people" | "endYear">,
  socialSecurity?: number,
): KeyHousehold => ({
  status: "MFJ",
  people: birthYears.map((birthYear) => ({ birthYear, socialSecurity })),
  endYear: 2030,
  ...h,
});

/** The plan with a purchase in 2026 (or dated expenses), its draws taxed 10% to `top`, then 30%. */
function plan(
  h: KeyHousehold,
  purchase: number | NonNullable<ProjectionInput["oneTimeExpenses"]>,
  {
    top = 10_000_000,
    grossUpForTaxes = true,
    asOfDate = "2026-01-01",
    strategy = {},
  }: {
    top?: number;
    grossUpForTaxes?: boolean;
    asOfDate?: string;
    strategy?: Partial<ProjectionInput["decumulationDefaults"]>;
  } = {},
) {
  const input = engineHousehold(h);
  const defaults = input.decumulationDefaults;
  const run: ProjectionInput = {
    ...input,
    asOfDate: new Date(asOfDate),
    oneTimeExpenses:
      typeof purchase === "number"
        ? [{ year: 2026, amount: purchase }]
        : purchase,
    decumulationDefaults: {
      ...defaults,
      ...strategy,
      distributionTaxRates: {
        ...defaults.distributionTaxRates,
        grossUpForTaxes,
        taxBrackets: [
          { threshold: 0, baseWithholding: 0, rate: 0.1 },
          { threshold: top, baseWithholding: top / 10, rate: 0.3 },
        ],
        standardDeduction: undefined,
      },
    },
  };
  const result = calculateProjection(run);
  const rowOf = (year: number) => {
    const row = result.projectionByYear.find((r) => r.year === year);
    assert(row?.phase === "decumulation", `${year} is a retirement year`);
    return row;
  };
  const row = rowOf(2026);
  assert(row.oneTimeExpense, "2026 charges the purchase");
  const { withdrawal, taxCost, unmetNeed, fromSocialSecurity } =
    row.oneTimeExpense;
  return {
    result,
    rowOf,
    row,
    purchase: { withdrawal, taxCost, unmetNeed, fromSocialSecurity },
  };
}

describe("answer key: a retirement year pays a purchase once", () => {
  // Both born 1962. IRA 1,000,000; spending 40,000; 10% to 50,000, then 30%.
  // Spending alone: 40,000 ÷ 0.9 = 44,444.44. With a 21,000 purchase the year
  // needs 61,000: W − 5,000 − 30% × (W − 50,000) = 61,000, so W = 51,000 ÷ 0.7 =
  // 72,857.14. The purchase adds 28,412.70, of which 7,412.70 is tax. The year's
  // tax is 72,857.14 − 61,000 = 11,857.14. The sustainable withdrawal stays 44,444.44.
  it("engine/OTE-retired-full [ENG-44] 21,000 withdraws 28,412.70; the recurring figures don't move", () => {
    const h = couple([1962, 1962], {
      traditionalIra: 1_000_000,
      spending: 40_000,
    });
    const { result, row, purchase } = plan(h, 21_000, { top: 50_000 });
    cents(
      purchase,
      { withdrawal: 28_412.7, taxCost: 7_412.7, unmetNeed: 0 },
      TOLERANCE,
    );
    cents(
      {
        target: row.targetWithdrawal,
        need: row.afterTaxNeed,
        spending: row.spending,
        total: row.totalWithdrawal,
        tax: row.taxCost,
        balance: row.retirementBalance,
        sustainable: result.sustainableWithdrawal,
      },
      {
        target: 44_444.44,
        need: 40_000,
        spending: 40_000,
        total: 72_857.14,
        tax: 11_857.14,
        balance: 927_142.86,
        sustainable: 44_444.44,
      },
      TOLERANCE,
    );
  });

  // As of March 7, 2026 has 10 of its 12 months left. Both born 1962, so both are
  // on Medicare in 2028. Spending 120,000 a year: 100,000 in 2026, withdrawn as
  // 111,111.11 at 10%, a rate of 133,333.33 a year. A 67,500 purchase withdraws
  // 75,000, once. 2026's whole-year MAGI is 133,333.33 + 75,000 = 208,333.33, under
  // the first IRMAA tier (218,000): no surcharge in 2028. Scaled to a whole year,
  // (111,111.11 + 75,000) × 12/10 = 223,333.33 would be over it.
  it("engine/OTE-retired-part-year [ENG-44] a part year 0 keeps the purchase whole: 2028 pays no IRMAA", () => {
    const h = couple([1962, 1962], {
      traditionalIra: 2_000_000,
      spending: 120_000,
    });
    const { result, rowOf, row, purchase } = plan(h, 67_500, {
      asOfDate: "2026-03-07",
    });
    cents(
      purchase,
      { withdrawal: 75_000, taxCost: 7_500, unmetNeed: 0 },
      TOLERANCE,
    );
    cents(
      {
        target: row.targetWithdrawal,
        spending: row.spending,
        sustainable: result.sustainableWithdrawal,
        irmaa: rowOf(2028).irmaaCost,
      },
      {
        target: 111_111.11,
        spending: 100_000,
        sustainable: 133_333.33,
        irmaa: 0,
      },
      TOLERANCE,
    );
  });

  // A loan payment of 500 a month and upkeep of 250, dated to each year they are
  // paid. As of October 7, 2026 has 3 months left: spending of 40,000 a year is
  // 10,000, withdrawn as 11,111.11, and the sender dates 3 months of each, 1,500 and
  // 750. The engine charges both as sent, never scaled: 2,250 ÷ 0.9 = 2,500. 2027 is
  // a whole year: 6,000 + 3,000 = 9,000, withdrawn as 10,000 beside 44,444.44. The
  // IRA ends 2027 at 500,000 − 11,111.11 − 2,500 − 44,444.44 − 10,000 = 431,944.45.
  it("engine/OTE-retired-loan-upkeep [ENG-44] dated payments are charged as sent, year by year", () => {
    const h = couple([1962, 1962], {
      traditionalIra: 500_000,
      spending: 40_000,
    });
    const { result, rowOf, row, purchase } = plan(
      h,
      [
        { year: 2026, amount: 1_500, label: "Loan" },
        { year: 2026, amount: 750, label: "Upkeep" },
        { year: 2027, amount: 6_000, label: "Loan" },
        { year: 2027, amount: 3_000, label: "Upkeep" },
      ],
      { asOfDate: "2026-10-07" },
    );
    cents(
      purchase,
      { withdrawal: 2_500, taxCost: 250, unmetNeed: 0 },
      TOLERANCE,
    );
    const second = rowOf(2027);
    assert(second.oneTimeExpense, "2027 charges its payments");
    cents(
      {
        firstTarget: row.targetWithdrawal,
        firstSpending: row.spending,
        need: second.oneTimeExpense.need,
        withdrawal: second.oneTimeExpense.withdrawal,
        target: second.targetWithdrawal,
        spending: second.spending,
        balance: second.retirementBalance,
        sustainable: result.sustainableWithdrawal,
      },
      {
        firstTarget: 11_111.11,
        firstSpending: 10_000,
        need: 9_000,
        withdrawal: 10_000,
        target: 44_444.44,
        spending: 40_000,
        balance: 431_944.45,
        sustainable: 44_444.44,
      },
      TOLERANCE,
    );
    assert(
      rowOf(2028).oneTimeExpense === undefined,
      "nothing is dated to 2028",
    );
  });

  // Both born 1958, 25,000 of Social Security each; spending 40,000. The 10,000
  // past spending pays the purchase first. The other 4,500 of a 14,500 purchase is
  // drawn at 10%: 5,000. Provisional income is 25,000 + 5,000 = 30,000, under
  // 32,000, so no Social Security is taxed (IRC § 86).
  it("engine/OTE-retired-ss [ENG-44] Social Security past spending pays 10,000 of 14,500", () => {
    const h = couple(
      [1958, 1958],
      { traditionalIra: 500_000, spending: 40_000 },
      25_000,
    );
    const { row, purchase } = plan(h, 14_500);
    cents(
      purchase,
      {
        withdrawal: 5_000,
        taxCost: 500,
        unmetNeed: 0,
        fromSocialSecurity: 10_000,
      },
      TOLERANCE,
    );
    cents(
      {
        target: row.targetWithdrawal,
        spending: row.spending,
        balance: row.retirementBalance,
      },
      { target: 0, spending: 40_000, balance: 495_000 },
      TOLERANCE,
    );
  });

  // Both born 1958, 50,000 of Social Security each and no other money; spending
  // 90,000. Provisional income is 50,000, so 6,000 + 85% × (50,000 − 44,000) =
  // 11,100 is taxable (IRC § 86) and owes 1,110 at 10%. Of the 10,000 past spending,
  // that tax comes first: 8,890 pays a 9,500 purchase, and 610 is unmet.
  it("engine/OTE-retired-ss-tax-first [ENG-44] Social Security pays its own tax before the purchase", () => {
    const h = couple([1958, 1958], { spending: 90_000 }, 50_000);
    const { result, row, purchase } = plan(h, 9_500);
    cents(
      purchase,
      { withdrawal: 0, unmetNeed: 610, fromSocialSecurity: 8_890 },
      TOLERANCE,
    );
    cents(
      {
        spending: row.spending,
        unmetNeed: row.unmetNeed ?? Number.NaN,
        failureYear: assessPlan(result).failureYear ?? Number.NaN,
      },
      { spending: 90_000, unmetNeed: 610, failureYear: 2026 },
      TOLERANCE,
    );
  });

  // Born 1951 and 1952. The first owns a 492,000 IRA: 75 in 2026, so the RMD is
  // 492,000 ÷ 24.6 = 20,000. Spending 9,000 asks for 10,000 at 10%; a 4,500
  // purchase asks for 5,000 more. The RMD takes out 20,000 and delivers 18,000:
  // 9,000 to spending, 4,500 to the purchase, and 4,500 is reinvested. The year
  // ends at 472,000 + 4,500 = 476,500.
  it("engine/OTE-retired-rmd [ENG-44] the RMD pays the purchase, and only the rest is reinvested", () => {
    const h = couple([1951, 1952], {
      traditionalIra: 492_000,
      spending: 9_000,
    });
    const { row, purchase } = plan(h, 4_500);
    cents(
      purchase,
      { withdrawal: 5_000, taxCost: 500, unmetNeed: 0 },
      TOLERANCE,
    );
    cents(
      {
        target: row.targetWithdrawal,
        total: row.totalWithdrawal,
        spending: row.spending,
        reinvested: row.reinvested.rmd,
        balance: row.retirementBalance,
      },
      {
        target: 10_000,
        total: 20_000,
        spending: 9_000,
        reinvested: 4_500,
        balance: 476_500,
      },
      TOLERANCE,
    );
  });

  // The same household with the gross-up off. Spending asks for 9,000 and would
  // deliver 8,100; the purchase asks for 4,500 ÷ 0.9 = 5,000 more. The RMD still
  // takes out 20,000 and delivers 18,000, so spending gets its whole 9,000, the
  // purchase 4,500, and 4,500 is reinvested.
  it("engine/OTE-retired-rmd-no-gross-up [ENG-44] a forced RMD pays both with the gross-up off", () => {
    const h = couple([1951, 1952], {
      traditionalIra: 492_000,
      spending: 9_000,
    });
    const { row, purchase } = plan(h, 4_500, { grossUpForTaxes: false });
    cents(
      purchase,
      { withdrawal: 5_000, taxCost: 500, unmetNeed: 0 },
      TOLERANCE,
    );
    cents(
      {
        target: row.targetWithdrawal,
        spending: row.spending,
        reinvested: row.reinvested.rmd,
        balance: row.retirementBalance,
      },
      {
        target: 9_000,
        spending: 9_000,
        reinvested: 4_500,
        balance: 476_500,
      },
      TOLERANCE,
    );
    assert(row.unmetNeedMaterial !== true, "the year is funded");
  });

  // Gross-up off: the 40,000 need is withdrawn as it is and delivers 36,000. A
  // 9,000 purchase still pays its own tax: 9,000 ÷ 0.9 = 10,000 more. The 4,000 of
  // tax spending is short by is the household's choice, so the year doesn't fail.
  it("engine/OTE-retired-no-gross-up [ENG-44] the purchase is grossed up even with the gross-up off", () => {
    const h = couple([1962, 1962], {
      traditionalIra: 1_000_000,
      spending: 40_000,
    });
    const { result, row, purchase } = plan(h, 9_000, {
      grossUpForTaxes: false,
    });
    cents(
      purchase,
      { withdrawal: 10_000, taxCost: 1_000, unmetNeed: 0 },
      TOLERANCE,
    );
    cents(
      {
        target: row.targetWithdrawal,
        spending: row.spending,
        balance: row.retirementBalance,
      },
      { target: 40_000, spending: 36_000, balance: 950_000 },
      TOLERANCE,
    );
    assert(row.unmetNeedMaterial !== true, "the year is funded");
    assert(assessPlan(result).failureYear !== 2026, "2026 doesn't fail");
  });

  // The strategy draws 4% of a 25,000 IRA, 1,000, with 75,000 of Social Security each
  // on top. At 10% each dollar drawn also makes 0.85 of benefits taxable (IRC § 86),
  // so a draw of W costs 3,235 + 0.185 × W: the 32,350 taxable with no draw is 6,000
  // + 85% × (75,000 − 44,000). The 1,000 brings 1,000 − 3,420 = −2,420, which Social
  // Security pays. A 1,000 purchase needs the year to bring −1,420: 0.815 × W = 1,815,
  // W = 2,226.99. So the purchase withdraws 1,226.99 and pays none of that −2,420.
  it("engine/OTE-retired-sized [ENG-44] a withdrawal-sized year's tax past its draw stays its own", () => {
    const h = couple(
      [1958, 1958],
      { traditionalIra: 25_000, spending: 10_000 },
      75_000,
    );
    const { row, purchase } = plan(h, 1_000, {
      strategy: {
        withdrawalStrategy: "constant_percentage",
        strategyParams: {
          constant_percentage: { withdrawalPercent: 0.04, floorPercent: 0 },
        },
      },
    });
    assert(row.withdrawalSized, "the strategy sizes the withdrawal");
    cents(
      purchase,
      { withdrawal: 1_226.99, taxCost: 226.99, unmetNeed: 0 },
      TOLERANCE,
    );
    cents(
      {
        target: row.targetWithdrawal,
        spending: row.spending,
        balance: row.retirementBalance,
      },
      { target: 1_000, spending: 147_580, balance: 22_773.01 },
      TOLERANCE,
    );
  });

  // Only 50,000 in the IRA. Spending takes 44,444.44 and is met. The last 5,555.56
  // delivers 5,000 of a 21,000 purchase: 16,000 is unmet, and the year fails.
  it("engine/OTE-retired-unmet [ENG-44] spending is paid first, and the unmet 16,000 fails the year", () => {
    const h = couple([1962, 1962], {
      traditionalIra: 50_000,
      spending: 40_000,
    });
    const { result, row, purchase } = plan(h, 21_000);
    cents(
      purchase,
      { withdrawal: 5_555.56, taxCost: 555.56, unmetNeed: 16_000 },
      TOLERANCE,
    );
    cents(
      {
        spending: row.spending,
        unmetNeed: row.unmetNeed ?? Number.NaN,
        failureYear: assessPlan(result).failureYear ?? Number.NaN,
      },
      { spending: 40_000, unmetNeed: 16_000, failureYear: 2026 },
      TOLERANCE,
    );
    // The stability reading is spending's alone: it drew its whole target and met its budget.
    const [first] = stabilityReading(result.projectionByYear);
    assert(first && !first.unfunded, "2026's spending is funded");
    cents(
      {
        draw: yearlyDraw(first.row),
        spending: first.spending,
        budget: first.budget,
      },
      { draw: 44_444.44, spending: 40_000, budget: 40_000 },
      TOLERANCE,
    );
  });
});
