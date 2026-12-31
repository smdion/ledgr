/**
 * Answer key, a conversion year's tax carried by the conversion (RET-11): the
 * tax a Roth conversion adds to the year's gains and NIIT, and the tax on the
 * gains its own brokerage sale realizes, are the conversion's, paid from the
 * Retirement brokerage, so the draw still delivers the spending it was sized
 * for. Figures are worked by hand from the law; the brackets are invented
 * (a conversion fills to the 32% band's top, 495,000) and the household
 * states no standard deduction; the gains table is the shipped 2026 one.
 * Invented households only.
 *
 * Citations: IRC 408A(d)(3)(A) (a conversion is gross income); IRC 1(h) and
 * Rev. Proc. 2025-32 § 4.03 (2026 MFJ gains: 0% to 98,900, 15% to 613,700,
 * 20% above); IRC 1411 (NIIT 3.8% of the lesser of net investment income
 * and MAGI over 250,000 MFJ); IRC 1012 (average cost: a sale's gain is its
 * share of the account's gain). Each line is rounded to the cent.
 */
import { describe, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import type {
  EngineDecumulationYear,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import { cents } from "../../fixtures/answer-key";
import { acct, household } from "../fixtures/two-person-household";

const ss = (personId: 1 | 2, birthYear: number) => ({
  personId,
  personName: personId === 1 ? "Ann" : "Bo",
  birthYear,
  startAge: 70,
  annualAmount: 0,
});

/** Ann (66) and Bo (65), before benefits and RMDs, with a 2,000,000 401(k)
 *  and a 1,500,000 brokerage holding 150,000 of basis (90% gain), convert to
 *  the 32% band's top in 2026, spending `expenses` a year from the brokerage. */
function conversionYear(expenses: number): EngineDecumulationYear {
  const base = household(
    [
      acct("Ann 401k", "401k", 2_000_000, 1),
      {
        ...acct("Joint brokerage", "brokerage", 1_500_000, 1, "afterTax"),
        startingBasis: 150_000,
      },
    ],
    {
      annualExpenses: expenses,
      decumulationAnnualExpenses: expenses,
      currentAge: 66,
      birthYear: 1960,
      perPersonBirthYears: [1960, 1961],
      socialSecurityEntries: [ss(1, 1960), ss(2, 1961)],
    },
    {
      withdrawalOrder: ["brokerage", "401k", "403b", "ira", "hsa"],
      withdrawalSplits: { "401k": 0, "403b": 0, ira: 0, brokerage: 1, hsa: 0 },
    },
  );
  const d = base.decumulationDefaults;
  const input: ProjectionInput = {
    ...base,
    decumulationDefaults: {
      ...d,
      distributionTaxRates: {
        ...d.distributionTaxRates,
        enableRothConversions: true,
        rothConversionTarget: 0.32,
        taxBrackets: [
          { threshold: 0, baseTax: 0, rate: 0.1 },
          { threshold: 24000, baseTax: 2400, rate: 0.12 },
          { threshold: 96000, baseTax: 11040, rate: 0.22 },
          { threshold: 205000, baseTax: 35020, rate: 0.24 },
          { threshold: 390000, baseTax: 79420, rate: 0.32 },
          { threshold: 495000, baseTax: 113020, rate: 0.35 },
        ],
      },
    },
  };
  const year = calculateProjection(input).projectionByYear[0];
  if (year?.phase !== "decumulation") throw new Error("2026 is retired");
  return year;
}

describe("answer key: a conversion year's added tax is the conversion's (RET-11)", () => {
  it("ret/RET11-6 [RET-11] the draw delivers its 100,000, and the conversion pays the gains tax and NIIT it adds and its own sale's", () => {
    // 2026 from 7 March: 10 of 12 months of 120,000 = 100,000, drawn from
    // the brokerage at 10% basis: gains 90,000. Alone they stack on no
    // ordinary income, all under 98,900 at 0%, and MAGI 90,000 is under
    // 250,000: no tax, so the draw is 100,000.
    // The conversion: 495,000 at the invented brackets, 113,020 of
    // ordinary tax. Its tax is sold from the brokerage, now 1,400,000 with
    // 140,000 of basis, so a sale of X realizes 0.9X of gain.
    // Before any sale, the draw's 90,000 of gains stack on 495,000 at 15%
    // (613,700 is 118,700 up): 13,500, and NIIT 3.8% × 90,000 = 3,420 (MAGI
    // less 250,000 is over the gains). Without the conversion they cost 0,
    // so it adds 113,020 + 13,500 + 3,420 = 129,940.
    // Selling that is 116,946 of gain, G = 206,946: 118,700 × 15% +
    // 88,246 × 20% = 35,454.20 and NIIT 7,863.95, so 26,398.15 more, 20.32
    // cents a sold dollar. The sale: 129,940 / (1 − 0.2031565) =
    // 163,068.40, 146,761.56 of gain, G = 236,761.56. Gains tax 17,805 +
    // 23,612.31 = 41,417.31, NIIT 8,996.94, so the conversion's tax is
    // 113,020 + 41,417.31 + 8,996.94 = 163,434.25.
    // The law's sale solves X = 128,505 + 0.2142X: 163,533.97. The gains
    // cross from 15% to 20%, so the direct sum is 99.72 (0.06%) under it.
    const y = conversionYear(120_000);
    cents(
      {
        spending: y.spending,
        taxCost: y.taxCost,
        unmetNeed: y.unmetNeed ?? 0,
        conversion: y.rothConversionAmount,
        conversionTax: y.rothConversionTaxCost,
      },
      {
        spending: 100_000,
        taxCost: 0,
        unmetNeed: 0,
        conversion: 495_000,
        conversionTax: 163_434.25,
      },
    );
  });

  it("ret/RET11-7 [RET-11] with nothing drawn, the gain the conversion's tax sale realizes is taxed, and that sale pays it too", () => {
    // No spending, so nothing is drawn and no gain is priced before the
    // conversion. The conversion's ordinary tax is 113,020; selling that
    // from the brokerage (10% basis) realizes 0.9 of gain a dollar. Stacked
    // on 495,000 it is under 613,700, at 15%, and NIIT takes 3.8% (MAGI
    // less 250,000 is over it): 16.92 cents a sold dollar. The sale:
    // 113,020 / 0.8308 = 136,037.55, 122,433.80 of gain, 3,733.80 of it
    // past 613,700 at 20%: 17,805 + 746.76, and NIIT 4,652.48. In all
    // 136,224.24. The law's sale is 107,085 / 0.7858 = 136,275.13: the
    // direct sum is 50.89 under it, for the gain that crossed.
    const y = conversionYear(0);
    cents(
      {
        conversion: y.rothConversionAmount,
        conversionTax: y.rothConversionTaxCost,
        taxCost: y.taxCost,
      },
      { conversion: 495_000, conversionTax: 136_224.24, taxCost: 0 },
    );
  });
});
