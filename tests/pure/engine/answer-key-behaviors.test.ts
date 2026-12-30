/**
 * Answer key, the decided engine behaviors (DECISIONS § November review
 * decisions, D1–D12; the pending-decisions table's D2, D6 and the EN3
 * todo item), written before their fixes as expected failures naming the
 * release and item (`v0.11.1 <ITEM>`). Each figure is worked by hand
 * beside it from the decision's text and the invented household.
 *
 * Household (`tests/pure/fixtures/two-person-household.ts`): Ann 78 (born
 * 1948), Bo 65 (born 1961), MFJ; as of 2026-03-07; flat 0% returns and no
 * inflation, so balances read straight; a flat 20% on taxable income
 * (`traditionalFallbackRate`), so a need N is a draw of N ÷ 0.8.
 *
 * Year 0's share (`context.ts`, ENG-05): as of March 7 (day ≤ 15, March
 * still to come) leaves 10 of 12 months, 10/12 of the year.
 *
 * Elsewhere: D1's case is strategies/N3 in `answer-key-routing.test.ts`;
 * LM3Y's (year 0 by checks left for a job held all year) is in
 * `tests/server/services/contributions/cap-pass.test.ts`; D3's (the month
 * comes from a job's end date, which only the payload reads) is engine/D3
 * in `tests/server/services/projection/engine-payload/answer-key-payload.test.ts`;
 * the engine's side of D3 (the split year, fed its work months) is in
 * `answer-key-split-year.test.ts`.
 *
 * The D4 and D12.x cases below read year 1 (2027), clear of year
 * 0's share (D2), unless a case says otherwise.
 *
 * The other decided behaviors are in their own files: year 0's share
 * (`answer-key-year0.test.ts`), the split retirement year
 * (`answer-key-split-year.test.ts`), retiring in year 0
 * (`answer-key-retiring-year0.test.ts`), Portfolio rows
 * (`answer-key-portfolio-rows.test.ts`) and brokerage goal draws
 * (`answer-key-goal-draws.test.ts`). Their shared readers are in
 * `answer-key-behaviors-helpers.ts`.
 */
import { describe, expect, it } from "vitest";
import { cents, xfail } from "../../fixtures/answer-key";
import { calculateProjection } from "@/lib/pure/engine";
import type { LumpSum } from "@/lib/pure/engine/types";
import { acct, household } from "../fixtures/two-person-household";
import { paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";
import {
  bands,
  IRA,
  retiredRow,
  taxRates,
  WORKING,
  workingRow,
  years,
} from "./answer-key-behaviors-helpers";

const D12_2 = `v0.11.1 EN2 D12.2 "Contribution limits grow by IRS indexing, rounded down by each limit's rule" (decision D12.2, UD-12)`;
const D12_9 = `v0.11.1 EN2 D12.9 "Indexed tax figures grow year by year with IRS rounding" (decision D12.9, UD-22)`;
const D12_16 = `v0.11.1 EN2 D12.16 "The tax multiplier scales income tax, above 1 too" (decision D12.16, UD-29)`;

describe("answer key: a retirement year with no work months reports its ramp apart", () => {
  // Retired from 2026 with no work months. Bo's Portfolio brokerage row of
  // 12,000 a year continues after retirement, and the brokerage ramp is
  // 1,000 a year. 2027 (year 1) reports both, never added to balances: the
  // row's 12,000 (no limit growth) and the ramp's 1,000 × 1 = 1,000. The part
  // records 13,000 in, as a split year's does: 12,000 of it the row's own
  // money, 1,000 the ramp. Own saving (contribution less ramp) is 12,000.
  it("engine/ramp-plain-retired [ENG-12] 2027 reports 13,000: the row's own 12,000 and the 1,000 ramp apart", () => {
    const boBrokerage = withAccountId({
      ...acct("Bo brokerage", "brokerage", 0, 2, "afterTax"),
      parentCategory: "Portfolio",
    });
    const y = retiredRow(
      years(
        {
          ...WORKING,
          retirementYear: 2026,
          decumulationAnnualExpenses: 40_000,
          brokerageContributionRamp: 1_000,
          contributionSpecs: [
            {
              category: "brokerage",
              name: "Bo brokerage",
              method: "fixed_annual",
              value: 12_000,
              salaryFraction: 0,
              baseAnnual: 12_000,
              taxTreatment: "after_tax",
              personId: 2,
              allocationPriority: 0,
              contributionScaling: "fixed_amount",
              parentCategory: "Portfolio",
              retirementBehavior: "continues_after_retirement",
              contributionAccountId: 8,
              account: paysInto(boBrokerage),
            },
          ],
        },
        [acct("Bo IRA", "ira", 1_000_000, 2), boBrokerage],
      ),
      2027,
    );
    const part = y.individualAccountBalances.find(
      (r) => r.name === "Bo brokerage",
    );
    const slice = y.sliceTotals.find((s) => s.category === "brokerage");
    const fields = (row: typeof part | typeof slice) => ({
      contribution: row?.contribution ?? 0,
      intentional: row?.intentionalContribution ?? 0,
      ramp: row?.rampContribution ?? 0,
    });
    const recorded = { contribution: 13_000, intentional: 12_000, ramp: 1_000 };
    cents({ reported: y.brokerageContribution }, { reported: 13_000 });
    cents(fields(part), recorded);
    cents(fields(slice), recorded);
  });

  // The same row, retired since 2013 and seen as of April 1 (9 months
  // left). Year 0 counts only its months in the plan, as its spending does:
  // 2026 reports 12,000 × 9/12 = 9,000, all of it the row's own money. Year 0
  // has no ramp.
  it("engine/Y0-retired-portfolio-row [ENG-05] a retired year 0 as of April 1 reports 9 months of a 12,000 continuing row: 9,000", () => {
    const boBrokerage = withAccountId({
      ...acct("Bo brokerage", "brokerage", 0, 2, "afterTax"),
      parentCategory: "Portfolio",
    });
    const y = retiredRow(
      years(
        {
          asOfDate: new Date(2026, 3, 1),
          decumulationAnnualExpenses: 40_000,
          contributionSpecs: [
            {
              category: "brokerage",
              name: "Bo brokerage",
              method: "fixed_annual",
              value: 12_000,
              salaryFraction: 0,
              baseAnnual: 12_000,
              taxTreatment: "after_tax",
              personId: 2,
              allocationPriority: 0,
              contributionScaling: "fixed_amount",
              parentCategory: "Portfolio",
              retirementBehavior: "continues_after_retirement",
              contributionAccountId: 8,
              account: paysInto(boBrokerage),
            },
          ],
        },
        [acct("Bo IRA", "ira", 1_000_000, 2), boBrokerage],
      ),
      2026,
    );
    const part = y.individualAccountBalances.find(
      (r) => r.name === "Bo brokerage",
    );
    cents(
      {
        reported: y.brokerageContribution,
        intentional: part?.intentionalContribution ?? 0,
      },
      { reported: 9_000, intentional: 9_000 },
    );
  });
});

describe("answer key: Social Security above the need (decision D6)", () => {
  // Roth IRA 1,000,000 only (no RMD); Ann's Social Security 100,000 a year
  // (claimed), need 60,000. Taxable Social Security (Pub 915 Worksheet 1,
  // MFJ): provisional income 0.5 × 100,000 = 50,000; 0.5 × (50,000 −
  // 32,000) = 9,000 capped at 6,000, plus 0.85 × (50,000 − 44,000) = 5,100:
  // 11,100. Its tax at the flat 20%: 2,220. D6: spending is the need,
  // 60,000, and the rest, 100,000 − 60,000 − 2,220 = 37,780, is reinvested
  // in a taxable brokerage. Read in 2027 (year 1), clear of year 0's share.
  const benefits = (annualAmount: number) => ({
    annualExpenses: 60_000,
    decumulationAnnualExpenses: 60_000,
    socialSecurityEntries: [
      {
        personId: 1,
        personName: "Ann",
        birthYear: 1948,
        startAge: 70,
        annualAmount,
      },
      {
        personId: 2,
        personName: "Bo",
        birthYear: 1961,
        startAge: 70,
        annualAmount: 0,
      },
    ],
  });

  it("engine/D6 [ENG-25] Social Security past the need and its tax is reinvested, not spent", () => {
    const ys = years(benefits(100_000), [
      acct("Roth IRA", "ira", 1_000_000, 1, "taxFree"),
    ]);
    const [y0, y1] = [ys[0]!, retiredRow(ys, 2027)];
    cents(y1.spending, 60_000);
    cents(y1.reinvested.socialSecurity, 37_780);
    cents(y1.balanceByTaxType.afterTax - y0.balanceByTaxType.afterTax, 37_780);
  });

  // The same household with a Traditional IRA 1,000,000 instead, read in
  // year 0 (10/12 of the year). Ann's RMD, 1,000,000 ÷ 24.1 = 41,493.78
  // (Table II, Bo more than 10 years younger), covers the need first (D1).
  // Need 60,000 × 10/12 = 50,000; Social Security 100,000 × 10/12 =
  // 83,333.33, so its surplus is 33,333.33 and nothing else is drawn.
  // Taxable Social Security: provisional income 41,493.78 + 41,666.67 =
  // 83,160.45; 0.85 × (83,160.45 − 44,000) + 6,000 = 39,286.38. Tax at 20%
  // on 41,493.78 + 39,286.38 = 80,780.16, rounded once: 16,156.03, all paid
  // by the surplus. The RMD's excess is all of it, 41,493.78; the surplus
  // left, 33,333.33 − 16,156.03 = 17,177.30, is reinvested beside it:
  // 58,671.08. Spending: 41,493.78 − 16,156.03 − 58,671.08 + 83,333.33 =
  // 50,000.
  it("engine/D6-RMD [RET-06] an RMD and Social Security past the need share one reinvestment", () => {
    const y0 = retiredRow(years(benefits(100_000), IRA()), 2026);
    cents(y0.rmdAmount, 41_493.78);
    cents(y0.taxCost, 16_156.03);
    cents(y0.rmdExcessAmount, 41_493.78);
    cents(y0.reinvested.rmd, 41_493.78);
    cents(y0.reinvested.socialSecurity, 17_177.3);
    cents(y0.spending, 50_000);
    cents(y0.balanceByTaxType.afterTax, 58_671.08);
  });

  // With RMD money set to be spent, the RMD's 41,493.78 is spent; Social
  // Security's 17,177.30 past the need is still reinvested (the setting
  // names RMD money only). Spending: 50,000 + 41,493.78 = 91,493.78.
  it("engine/D6-spend [RET-06] spent RMD money leaves Social Security's surplus reinvested", () => {
    const y0 = retiredRow(
      years(benefits(100_000), IRA(), { rmdExcessHandling: "spend" }),
      2026,
    );
    cents(y0.rmdExcessAmount, 41_493.78);
    cents(y0.reinvested.rmd, 0);
    cents(y0.reinvested.socialSecurity, 17_177.3);
    cents(y0.spending, 91_493.78);
    cents(y0.balanceByTaxType.afterTax, 17_177.3);
  });
});

describe("answer key: a brokerage too small for the conversion's tax (decision D4)", () => {
  // Bo (65, no RMD) holds a Traditional IRA 400,000, a Roth IRA 100,000
  // and a brokerage 5,000 (all basis, so selling it realizes no gain).
  // Invented brackets: 10% up to 500,000, 37% above; conversions on, to
  // the 10% bracket. Read in 2026, the first year that converts (D2's
  // share changes the draw, not this): the room to 500,000 is far more
  // than the brokerage's 5,000 can pay 10% on. D4: the tax comes from the
  // brokerage, never the Roth, and a short brokerage shrinks the
  // conversion to what it can pay: 5,000 ÷ 10% = 50,000 converted, all
  // 5,000 of brokerage spent. (Until v0.11.1's CV1 the whole conversion
  // was skipped when the brokerage couldn't pay all of its tax.)
  it("engine/D4 [RET-11] a short brokerage shrinks the conversion to the tax it can pay", () => {
    const y0 = retiredRow(
      years(
        {},
        [
          acct("Bo IRA", "ira", 400_000, 2),
          acct("Bo Roth IRA", "ira", 100_000, 2, "taxFree"),
          acct("Bo brokerage", "brokerage", 5_000, 2, "afterTax"),
        ],
        taxRates({
          taxBrackets: [
            { threshold: 0, baseWithholding: 0, rate: 0.1 },
            { threshold: 500_000, baseWithholding: 50_000, rate: 0.37 },
          ],
          enableRothConversions: true,
          rothConversionTarget: 0.1,
        }),
      ),
      2026,
    );
    cents(
      {
        converted: y0.rothConversionAmount,
        conversionTax: y0.rothConversionTaxCost,
        brokerage: y0.balanceByTaxType.afterTax,
      },
      { converted: 50_000, conversionTax: 5_000, brokerage: 0 },
    );
  });

  // Ann's Traditional IRA 1,000,000 and Roth IRA 100,000, a Retirement
  // brokerage at $0, need 12,000 a year (10,000 in year 0's 10/12), 10%
  // to 500,000 with no deduction, conversions to the 10% bracket. Her
  // RMD, 41,493.78, covers the need; past its 10% tax, 4,149.38, the
  // 27,344.40 left is reinvested before the conversion (RET-06), so it
  // pays the conversion's tax: 27,344.40 ÷ 10% = 273,444.00 converted (the
  // largest cent whose exact tax the cash covers), and the brokerage ends empty.
  it("engine/D4-RMD [RET-11] RMD money past the need pays the same year's conversion tax", () => {
    const y0 = retiredRow(
      years(
        { annualExpenses: 12_000, decumulationAnnualExpenses: 12_000 },
        [
          acct("Ann IRA", "ira", 1_000_000, 1),
          acct("Ann Roth IRA", "ira", 100_000, 1, "taxFree"),
          acct("Ann brokerage", "brokerage", 0, 1, "afterTax"),
        ],
        bands(500_000, {
          enableRothConversions: true,
          rothConversionTarget: 0.1,
        }),
      ),
      2026,
    );
    cents(
      {
        rmd: y0.rmdAmount,
        tax: y0.taxCost,
        converted: y0.rothConversionAmount,
        conversionTax: y0.rothConversionTaxCost,
        reinvested: y0.reinvested.rmd,
        brokerage: y0.balanceByTaxType.afterTax,
        spending: y0.spending,
      },
      {
        rmd: 41_493.78,
        tax: 4_149.38,
        converted: 273_444,
        conversionTax: 27_344.4,
        reinvested: 27_344.4,
        brokerage: 0,
        spending: 10_000,
      },
    );
  });

  // The same, with 50,000 already in the brokerage and IRMAA on top of the
  // budget. The conversion's tax passes the year's 27,344.40 of RMD money,
  // so none of that credit is left: the charge read from year 0's own MAGI
  // is never taken from the older money, and comes out of spending. That
  // MAGI is before the conversion: the RMD and a planned withdrawal's
  // 200,000 of gain from Portfolio money, 241,493.78, over 218,000.
  it("engine/D4-RMD-irmaa [RET-06] a conversion's tax that used up the RMD credit leaves the own-year charge to spending", () => {
    const y0 = retiredRow(
      years(
        {
          annualExpenses: 12_000,
          decumulationAnnualExpenses: 12_000,
          irmaaOnTopOfBudget: true,
          brokerageWithdrawals: [{ id: "w", year: 2026, amount: 200_000 }],
        },
        [
          acct("Ann IRA", "ira", 1_000_000, 1),
          acct("Ann Roth IRA", "ira", 100_000, 1, "taxFree"),
          acct("Ann brokerage", "brokerage", 50_000, 1, "afterTax"),
          {
            ...acct("Ann Portfolio", "brokerage", 200_000, 1, "afterTax"),
            startingBasis: 0,
            parentCategory: "Portfolio",
          },
        ],
        bands(500_000, {
          enableRothConversions: true,
          rothConversionTarget: 0.1,
        }),
      ),
      2026,
    );
    expect(y0.irmaaPaid).toBeGreaterThan(0);
    expect(y0.rothConversionTaxCost).toBeGreaterThan(27_344.4);
    cents(y0.reinvested.rmd, 27_344.4);
    cents(y0.spending, 10_000 - y0.irmaaPaid!);
  });
});

describe("answer key: limits grown into 2027 (decision D12.2)", () => {
  // Ann (78, catch-up eligible) works until 2035 on 200,000 and saves all
  // of it, so each limit binds. The fixture's limits: 401(k) 23,500 plus
  // the 7,500 catch-up; IRA 7,000 plus 1,000; grown 3% a year. D12.2:
  // grow with the plan's rate, then round down as each limit's rule says:
  // 401(k) 23,500 × 1.03 = 24,205 → 24,000 (IRC § 402(g)(4), $500
  // multiples), catch-up 7,500 × 1.03 = 7,725 → 7,500 (§ 414(v)(2)(C),
  // $500): 31,500. IRA 7,000 × 1.03 = 7,210 → 7,000 (§ 219(b)(5)(C)(i),
  // $500), catch-up 1,000 × 1.03 = 1,030 → 1,000 (§ 219(b)(5)(C)(iii),
  // $100): 8,000. Today each grows unrounded: 31,930 and 8,240. (The
  // HSA is left out: its 1,000 catch-up is fixed by § 223(b)(3)(B), and
  // D12.2's "grow the catch-ups" doesn't say whether that one grows.)
  xfail({
    id: "engine/D12.2 [LIM-27]",
    todo: D12_2,
    run: () => {
      const h = household([acct("Ann 401k", "401k", 100_000, 1)], {
        ...WORKING,
        currentSalary: 200_000,
        limitGrowthRate: 0.03,
      });
      const ys = calculateProjection({
        ...h,
        accumulationDefaults: {
          ...h.accumulationDefaults,
          contributionRate: 1,
        },
      }).projectionByYear;
      const limit = (category: string) =>
        workingRow(ys, 2027).slots.find((s) => s.category === category)!
          .irsLimit;
      return { k401: limit("401k"), ira: limit("ira") };
    },
    expected: { k401: 31_500, ira: 8_000 },
    today: { k401: 31_930, ira: 8_240 },
  });
});

describe("answer key: Social Security's first year (decision D12.3)", () => {
  // Bo, born July 1961, claims 24,000 a year at 67: July 2028. D12.3:
  // paid from the claim month, so 2028 gets July–December, 24,000 × 6/12
  // = 12,000, and 2029 the whole 24,000 (no inflation).
  it("engine/D12.3 [RET-32] Bo claims at 67 in July 2028: 12,000, then 24,000", () => {
    const ys = years(
      {
        socialSecurityEntries: [
          {
            personId: 1,
            personName: "Ann",
            birthYear: 1948,
            startAge: 70,
            annualAmount: 0,
          },
          {
            personId: 2,
            personName: "Bo",
            birthYear: 1961,
            startAge: 67,
            annualAmount: 24_000,
          },
        ],
        people: [
          { personId: 1, birthYear: 1948, birthMonth: 1, medicarePartD: true },
          { personId: 2, birthYear: 1961, birthMonth: 7, medicarePartD: true },
        ],
      },
      [acct("Roth IRA", "ira", 1_000_000, 1, "taxFree")],
    );
    const paid = {
      ss2028: retiredRow(ys, 2028).ssIncome,
      ss2029: retiredRow(ys, 2029).ssIncome,
    };
    cents(paid, { ss2028: 12_000, ss2029: 24_000 });
  });
});

describe("answer key: the standard deduction grown into 2027 (decision D12.9)", () => {
  // A 2026 standard deduction of 32,200 (MFJ, the 2026 tax data), grown
  // at 3% inflation (no 65+ add-on in this fixture). D12.9: grow year by
  // year from the latest published year with the figure's IRS rounding:
  // 32,200 × 1.03 = 33,166, an increase of 966 rounded down to a multiple
  // of $50 (IRC § 63(c)(4)): 33,150. Today it grows unrounded, 33,166.
  xfail({
    id: "engine/D12.9 [TAX-23]",
    todo: D12_9,
    run: () =>
      retiredRow(
        years(
          { inflationRate: 0.03 },
          [acct("Roth IRA", "ira", 1_000_000, 1, "taxFree")],
          taxRates({ standardDeduction: 32_200, taxDataYear: 2026 }),
        ),
        2027,
      ).standardDeduction ?? NaN,
    expected: 33_150,
    today: 33_166,
  });
});

describe("answer key: the salary cap in today's dollars (decision D12.10)", () => {
  // Ann earns 100,000, raised 5% a year (none in year 0, which D12.10
  // also decides), capped at 105,000 in today's
  // dollars; inflation 3%. D12.10: the cap is a ceiling in today's
  // dollars, so it grows one year of inflation a year from year 0
  // (D12.11's index). 2028: 100,000 × 1.05² = 110,250 under the cap's
  // 105,000 × 1.03² = 111,394.50; 2029: 115,762.50 over the cap's
  // 105,000 × 1.03³ = 114,736.34.
  it("engine/D12.10 [ENG-08] a 105,000 cap is 114,736.34 in 2029", () => {
    const ys = years(
      {
        ...WORKING,
        salaryGrowthRate: 0.05,
        salaryCap: 105_000,
        inflationRate: 0.03,
      },
      [acct("Roth IRA", "ira", 1_000_000, 1, "taxFree")],
    );
    cents(
      {
        s2028: workingRow(ys, 2028).projectedSalary,
        s2029: workingRow(ys, 2029).projectedSalary,
      },
      { s2028: 110_250, s2029: 114_736.34 },
      0.01,
    );
  });
});

describe("answer key: a tax multiplier above 1 (decision D12.16)", () => {
  // Bo's Traditional IRA (65, no RMD) funds a 40,000 need; invented
  // brackets, one 37% rate on every dollar; tax multiplier 1.4 (a stand-in
  // for state tax). D12.16: the multiplier scales income tax, 37% × 1.4 =
  // 51.8%, and the gross-up handles it: 40,000 ÷ (1 − 0.518) = 82,987.55
  // drawn, 42,987.55 of tax. Today the effective rate is capped at 50%
  // (`MAX_EFFECTIVE_TAX_RATE`): 80,000 drawn, 40,000 of tax.
  xfail({
    id: "engine/D12.16 [TAX-13]",
    todo: D12_16,
    run: () => {
      const y1 = retiredRow(
        years(
          {},
          [acct("Bo IRA", "ira", 1_000_000, 2)],
          taxRates({
            taxBrackets: [{ threshold: 0, baseWithholding: 0, rate: 0.37 }],
            taxMultiplier: 1.4,
          }),
        ),
        2027,
      );
      return { draw: y1.totalWithdrawal, tax: y1.taxCost };
    },
    expected: { draw: 82_987.55, tax: 42_987.55 },
    today: { draw: 80_000, tax: 40_000 },
  });
});

describe("answer key: a lump sum in a retirement year (decision D12.18)", () => {
  // Roth IRA 1,000,000 only (no RMD, no tax), need 40,000; a lump sum (no
  // tax type: not taxable, D12.18's default) arrives in 2027. D12.18: an
  // inflow covers the year's need first. (Its outflow half has no input: a
  // lump sum's amount is positive.) Spending is 40,000 in every case.
  const lumpSumYear = (
    lumpSum: LumpSum,
    strategy: Parameters<typeof years>[2] = {},
  ) => {
    const y1 = retiredRow(
      years(
        { decumulationOverrides: [{ year: 2027, lumpSums: [lumpSum] }] },
        [acct("Roth IRA", "ira", 1_000_000, 1, "taxFree")],
        strategy,
      ),
      2027,
    );
    return {
      draw: y1.totalWithdrawal,
      brokerage: y1.balanceByTaxType.afterTax,
      basis: y1.balanceByTaxType.afterTaxBasis,
      toSpending: y1.lumpSumToSpending ?? 0,
      spending: y1.spending,
    };
  };

  // 30,000 for the brokerage: the Roth draws only 40,000 − 30,000 = 10,000,
  // and nothing is left to land.
  it("engine/D12.18 [ENG-13] 30,000 pays the need first, and the Roth draws 10,000", () => {
    cents(lumpSumYear({ amount: 30_000, targetAccount: "brokerage" }), {
      draw: 10_000,
      brokerage: 0,
      toSpending: 30_000,
      spending: 40_000,
    });
  });

  // 100,000: the need's 40,000 is paid and 60,000 lands as new basis.
  it("engine/D12.18-past [ENG-13] past the need, the rest lands in the account", () => {
    cents(lumpSumYear({ amount: 100_000, targetAccount: "brokerage" }), {
      draw: 0,
      brokerage: 60_000,
      basis: 60_000,
      toSpending: 40_000,
      spending: 40_000,
    });
  });

  // Constant Percentage draws its share of the balance whatever arrives, so
  // there is no need to pay: the lump sum lands whole.
  it("engine/D12.18-sized [ENG-13] a year the strategy sizes keeps its draw, and it lands whole", () => {
    const year = lumpSumYear(
      { amount: 30_000, targetAccount: "brokerage" },
      { withdrawalStrategy: "constant_percentage" },
    );
    cents(year, { brokerage: 30_000, toSpending: 0, spending: year.draw });
  });

  // Portfolio money is never retirement's to spend.
  it("engine/D12.18-portfolio [ENG-13] a Portfolio lump sum lands whole", () => {
    cents(
      lumpSumYear({
        amount: 30_000,
        targetAccount: "brokerage",
        targetParentCategory: "Portfolio",
      }),
      { draw: 40_000, brokerage: 30_000, toSpending: 0, spending: 40_000 },
    );
  });

  // Money for an IRA is that account's: paying spending with it would skip a
  // Traditional one's tax. The Roth draws 40,000.
  it("engine/D12.18-ira [ENG-13] a lump sum for an IRA lands whole", () => {
    cents(lumpSumYear({ amount: 30_000, targetAccount: "ira" }), {
      draw: 40_000,
      toSpending: 0,
      spending: 40_000,
    });
  });
});
