/** The tax a sale's long-term gains add to a year: priced on that year's income; with no filing
 *  status, at the flat brokerage rate. */
import { roundToCents } from "../../utils/math";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import { scheduleDGainsTax } from "@/lib/pure/tax/ltcg";
import { computeNiit } from "@/lib/pure/tax/niit";
import { yearMagi, type YearIncome } from "@/lib/pure/tax/year-income";
import {
  estimateEffectiveTaxRate,
  taxableSSFor,
  type computeTaxFromSlots,
} from "./tax-estimation";

type SlotTaxRates = Parameters<typeof computeTaxFromSlots>[0]["taxRates"];

/** A year a sale is priced in: its income before the sale (the gains sold so far in it included),
 *  its return's filing status and its rates, grown to the year (`yearSlotRates`). */
export type GainsYear = {
  income: YearIncome;
  filingStatus: ReturnFilingStatus | null | undefined;
  taxRates: Pick<
    SlotTaxRates,
    | "brokerage"
    | "taxBrackets"
    | "taxMultiplier"
    | "standardDeduction"
    | "ltcgBrackets"
  >;
};

/** The year's income with its gains at `gains`. Its taxable Social Security moves by what the
 *  gains add to provisional income (Pub 915); with no filing status it stays. */
function incomeAt(
  { income, filingStatus }: Omit<GainsYear, "taxRates">,
  gains: number,
): YearIncome {
  const realizedGains = roundToCents(gains);
  if (!filingStatus) return { ...income, realizedGains };
  const { gross, taxable } = income.socialSecurity;
  const taxableAt = (sold: number) =>
    taxableSSFor(
      gross,
      income.wages,
      {
        totalTraditionalWithdrawal: income.traditionalDraws,
        rothTaxableGrowth: income.rothTaxableGrowth,
        brokerageGainsPortion: sold,
      },
      filingStatus,
      income.rothConversions,
    );
  const moved = taxableAt(realizedGains) - taxableAt(income.realizedGains);
  return {
    ...income,
    realizedGains,
    socialSecurity: { gross, taxable: roundToCents(taxable + moved) },
  };
}

/** The year's income with a sale's gains added. */
export const withSaleGains = (
  year: Omit<GainsYear, "taxRates">,
  gains: number,
): YearIncome => incomeAt(year, year.income.realizedGains + gains);

/** What `gains` add to the year's tax, in cents: the year's tax with them less its tax without.
 *  That is the ordinary tax on the Social Security they make taxable, the long-term gains tax
 *  stacked on the year's income (`scheduleDGainsTax`) and the NIIT (IRC § 1411). */
export function yearGainsTax(year: GainsYear, gains: number): number {
  if (gains <= 0) return 0;
  const { filingStatus, taxRates } = year;
  if (!filingStatus) return roundToCents(gains * taxRates.brokerage);
  const brackets = taxRates.taxBrackets ?? [];
  const { taxMultiplier, standardDeduction } = taxRates;
  const ordinaryTax = (agi: number) =>
    agi *
    estimateEffectiveTaxRate(agi, brackets, taxMultiplier, standardDeduction);
  const taxAt = (sold: number) => {
    const income = incomeAt(year, sold);
    // The year's ordinary income: its AGI less its gains.
    const ordinary = yearMagi({ ...income, realizedGains: 0 }, "niit");
    return (
      ordinaryTax(ordinary) +
      scheduleDGainsTax(
        ordinary,
        sold,
        filingStatus,
        taxRates,
        estimateEffectiveTaxRate,
      ) +
      computeNiit(yearMagi(income, "niit"), sold, filingStatus)
    );
  };
  const before = year.income.realizedGains;
  return roundToCents(Math.max(0, taxAt(before + gains) - taxAt(before)));
}
