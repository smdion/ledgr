import { roundToCents } from "../../../utils/math";
import { computeNiit } from "../../tax/niit";
import {
  getLtcgRate,
  scheduleDGainsTax,
  ltcgStackBase,
} from "@/lib/pure/tax/ltcg";
import { estimateEffectiveTaxRate } from "../tax-estimation";
import { unroundedTaxAbove } from "../draw-cost";
import type { ConversionTaxTerms } from "../conversion-tax";
import { yearMagi } from "@/lib/pure/tax/year-income";
import { conversionTaxCategory } from "../../../config/account-types";
import { taxSaleGains } from "../individual-accounts/conversion";
import type {
  DecumulationYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";
import type { DecumulationFlow } from "./tax-year-settlement";
import { pricedYearIncome } from "./whole-tax-year";

/** The flow once the conversion year is re-priced: what the shortfall and
 *  the cliff checks read. */
export type RepricedFlow = DecumulationFlow & {
  repriced: ReturnType<typeof repriceConversionYear>;
};

/** The priced year's terms the re-pricing reads. */
type PricedTerms = Pick<DecumulationFlow, "rmd" | "priced" | "parts">;

/** A conversion, the year's taxable benefits with it, and the gains its tax sale realizes. */
type Converted = {
  rothConversionAmount: number;
  taxableSSWithConversion: number;
  saleGains: number;
};

/** The conversion year re-priced: the row keeps the tax its draw was sized for, and the
 *  conversion's tax (`conversionTaxOf`) carries all it adds, gains tax and NIIT included. */
export function repriceConversionYear(
  ctx: ProjectionContext,
  thisYear: DecumulationYear,
  flow: PricedTerms & { conversion: Converted },
) {
  const { conversion } = flow;
  // The year's income holds the sale's gains, and benefits taxable with them, as the IRMAA cap reads.
  const year = {
    ...priceConversionYear(ctx, thisYear, flow, conversion),
    saleGains: conversion.saleGains,
  };
  if (conversion.rothConversionAmount <= 0) return year;
  const drawOnly = priceConversionYear(ctx, thisYear, flow, noConversion(flow));
  return { ...year, taxCost: drawOnly.taxCost };
}

/** The year with no conversion: its benefits taxable as the draw was priced. */
const noConversion = (flow: PricedTerms): Converted => ({
  rothConversionAmount: 0,
  taxableSSWithConversion: flow.priced.taxableSS,
  saleGains: 0,
});

/** What a conversion adds past its ordinary tax (`conversionTaxOf`): the gains tax and NIIT on the
 *  year with it, and the gain its tax sale realizes (by balance, average cost). */
export function conversionTaxOnTop(
  ctx: ProjectionContext,
  state: Pick<ProjectionLoopState, "indBalance" | "brokBasis">,
  thisYear: DecumulationYear,
  flow: PricedTerms,
): ConversionTaxTerms {
  // Priced once a conversion asks: most years have none.
  let drawOnly: number | undefined;
  const drawOnlyTax = () =>
    (drawOnly ??= priceConversionYear(
      ctx,
      thisYear,
      flow,
      noConversion(flow),
    ).unroundedTaxCost);
  const parts = {
    accounts: ctx.indAccounts,
    balances: state.indBalance,
    keyOf: ctx.indKey,
    basis: state.brokBasis,
  };
  // The sale from the parts that pay the tax, read at the first sale priced: a conversion
  // prices its tax's sale before it moves anything.
  let gainsOf: ReturnType<typeof taxSaleGains> | undefined;
  const saleGainsOf = (sold: number) => {
    if (sold <= 0) return 0;
    gainsOf ??= taxSaleGains(parts, conversionTaxCategory());
    return gainsOf(sold);
  };
  const gainsTaxAdded: ConversionTaxTerms["gainsTaxAdded"] = (
    rothConversionAmount,
    taxableSSWithConversion,
    saleGains,
  ) =>
    priceConversionYear(ctx, thisYear, flow, {
      rothConversionAmount,
      taxableSSWithConversion,
      saleGains,
    }).unroundedTaxCost - drawOnlyTax();
  return { gainsTaxAdded, saleGainsOf };
}

/** The year's tax with `conversion`: the gains (the draw's and its tax sale's) re-priced on the
 *  ordinary income it adds, then NIIT on the year's MAGI. */
function priceConversionYear(
  ctx: ProjectionContext,
  thisYear: DecumulationYear,
  flow: PricedTerms,
  conversion: Converted,
) {
  const { filingStatus } = ctx.input;
  const { tables } = thisYear;
  const { grownLtcgBrackets } = tables;
  const taxRates = {
    ...thisYear.taxRates,
    taxBrackets: tables.grownTaxBrackets,
  };
  const { taxFromSlots, priceTax, taxableSS } = flow.priced;
  // The deduction priceYearTax priced the year with (the conversion's too).
  const grownStandardDeduction = flow.priced.standardDeduction;
  const { actualTaxableIncome } = flow.parts;
  const { rothConversionAmount, taxableSSWithConversion } = conversion;
  const { saleGains } = conversion;
  const brokerageGainsPortion = flow.parts.brokerageGainsPortion + saleGains;
  let brokerageTaxCost = taxFromSlots.brokerageTaxCost;
  // The year's tax before its one rounding: the row's is the part above the pay's own tax.
  let unroundedTax = taxFromSlots.unroundedTaxCost;
  // Roth conversions are ordinary income, with the benefits they make taxable,
  // and can push the gains into a higher LTCG bracket: the gains are re-priced
  // on the revised ordinary income, and the shown rate reads it as taxable income.
  let postConversionLtcgRate: number;
  const ordinaryWithConversion =
    actualTaxableIncome +
    rothConversionAmount +
    (taxableSSWithConversion - taxableSS);
  const revised = ltcgStackBase(
    ordinaryWithConversion,
    grownStandardDeduction,
    brokerageGainsPortion,
  );
  const revisedOrdinary = revised.ordinaryTaxable;
  const stackTop = revised.top;
  if (rothConversionAmount > 0 && filingStatus && brokerageGainsPortion > 0) {
    brokerageTaxCost = roundToCents(
      scheduleDGainsTax(
        ordinaryWithConversion,
        brokerageGainsPortion,
        filingStatus,
        {
          ...taxRates,
          standardDeduction: grownStandardDeduction,
          ltcgBrackets: grownLtcgBrackets,
        },
        estimateEffectiveTaxRate,
      ),
    );
    // Marginal rate at the top of the gains stack — display only, tax is in brokerageTaxCost
    postConversionLtcgRate = getLtcgRate(
      stackTop,
      filingStatus,
      grownLtcgBrackets,
    );
    // Re-priced through the same computeTaxFromSlots call, never a hand copy; the
    // benefits the conversion makes taxable are taxed in the conversion's tax.
    unroundedTax = priceTax(taxableSS, brokerageTaxCost).unroundedTaxCost;
  } else {
    // With no filing status the tax sale's gains pay the flat rate, as the draw's do.
    if (saleGains > 0)
      unroundedTax = priceTax(
        taxableSS,
        brokerageGainsPortion * taxRates.brokerage,
      ).unroundedTaxCost;
    // Display-only: marginal bracket at the ceiling of the gains stack.
    // No tax is actually computed from this value.
    postConversionLtcgRate =
      brokerageGainsPortion > 0 && filingStatus
        ? getLtcgRate(stackTop, filingStatus, grownLtcgBrackets)
        : brokerageGainsPortion > 0
          ? taxRates.brokerage
          : filingStatus
            ? getLtcgRate(revisedOrdinary, filingStatus, grownLtcgBrackets)
            : taxRates.brokerage;
  }

  // The work months' pay pays its own tax: the row's is what the draws and conversion add.
  const taxAbove = unroundedTaxAbove(
    { unroundedTaxCost: unroundedTax },
    flow.priced.cost.pay.taxAlone,
  );
  const income = {
    ...pricedYearIncome(thisYear, flow, conversion),
    realizedGains: brokerageGainsPortion,
  };
  // --- NIIT (Net Investment Income Tax, 3.8% surtax) ---
  // Applies to lesser of net investment income or MAGI exceeding threshold.
  // Roth conversions raise MAGI but are NOT net investment income.
  const currentYearMagi = yearMagi(income);
  const niitAmount = filingStatus
    ? computeNiit(currentYearMagi, brokerageGainsPortion, filingStatus)
    : 0;
  // NIIT is its own cent line; the year's tax is rounded once.
  const unroundedTaxCost = taxAbove + niitAmount;
  const taxCost = roundToCents(unroundedTaxCost);

  return {
    taxCost,
    unroundedTaxCost,
    postConversionLtcgRate,
    income,
    niitAmount,
  };
}
