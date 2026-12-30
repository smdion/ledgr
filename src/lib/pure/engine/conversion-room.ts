/** A Roth conversion's room this year: the bracket target it fills to and the income under that target's top. */
import { roundToCents } from "../../utils/math";
import { incomeCapForMarginalRate } from "./tax-estimation";
import type { RateTableRow } from "@/lib/pure/tax/rate-tables";
import { getAllCategories } from "../../config/account-types";
import type {
  AccountBalances,
  TaxBuckets,
} from "../accounts/account-balances.types";
import type { NonRetirementExclusion } from "@/lib/pure/accounts/eligibility";
import { largestConversion, type ConversionIncome } from "./conversion-income";

/** The Traditional money a conversion can draw on: the pre-tax balance less Portfolio-parented
 *  Traditional, which isn't retirement money. */
export function convertiblePreTax(
  balances: Pick<TaxBuckets, "preTax">,
  accountBalance: AccountBalances,
  nonRetirement: NonRetirementExclusion,
): number {
  const excluded = getAllCategories().reduce((sum, category) => {
    if (accountBalance[category].structure !== "roth_traditional") return sum;
    return sum + nonRetirement.trad[category];
  }, 0);
  return roundToCents(balances.preTax - excluded);
}

/** A conversion rate (`conversionRate`) of 0 turns conversions off; a bracket target of 0 the
 *  conversion falls back to is the 0% band, as for withdrawals (Q-conversion-zero-2).
 *  Routing's reservation and the conversion both read this. */
export const conversionOff = (rate: number | undefined) => rate === 0;

/** The conversion's own rate: the year's `rothConversionTarget`, else the plan's. */
export const conversionRate = (
  config: { rothConversionTarget?: number },
  taxRates: { rothConversionTarget?: number },
) => config.rothConversionTarget ?? taxRates.rothConversionTarget;

/** What routing's conversion reservation reads, as `performRothConversion` resolves it: the
 *  target (the rate, else the bracket target; the year's first), and, when the year converts
 *  (`conversionOff` on the rate), the Traditional it can draw on before this year's draws. */
export function conversionRoutingInputs(
  config: { rothConversionTarget?: number; rothBracketTarget?: number },
  taxRates: {
    enableRothConversions?: boolean;
    rothConversionTarget?: number;
    rothBracketTarget?: number;
  },
  source: Readonly<Parameters<typeof convertiblePreTax>>,
) {
  const rate = conversionRate(config, taxRates);
  const conversionTarget =
    rate ?? config.rothBracketTarget ?? taxRates.rothBracketTarget;
  return {
    conversionTarget,
    conversion:
      taxRates.enableRothConversions && !conversionOff(rate)
        ? { source: convertiblePreTax(...source) }
        : undefined,
  };
}

interface ConversionRoomInput {
  /** The conversion rate (`conversionRate`; never 0 here: 0 opts out before). */
  configTarget: number | undefined;
  rothBracketTarget: number | undefined;
  /** The Traditional money there is to convert (`convertiblePreTax`). */
  convertible: number;
  yearTaxableIncome: number;
  /** The income a conversion adds, the benefits it makes taxable included. */
  income: Pick<ConversionIncome, "ordinary" | "within">;
  /** The gains a conversion's tax sale realizes (`conversionTaxOf`); the benefits they make
   *  taxable fill the band too (`income.ordinary`), the gains themselves are taxed above it. */
  saleGainsAt: (conversion: number) => number;
  taxBrackets: RateTableRow[];
  standardDeduction?: number;
}

/** The conversion that fills the target's room (≥ 0), at most `convertible`. Null when there is no
 *  target. */
export function conversionRoomFor(input: ConversionRoomInput): number | null {
  const {
    convertible,
    yearTaxableIncome,
    income,
    saleGainsAt,
    taxBrackets,
    standardDeduction,
  } = input;
  const conversionTarget = input.configTarget ?? input.rothBracketTarget;
  if (conversionTarget == null) return null;
  const limit = roundToCents(
    Math.max(
      0,
      incomeCapForMarginalRate(
        conversionTarget,
        taxBrackets,
        standardDeduction,
      ) - yearTaxableIncome,
    ),
  );
  // The sale's benefits only add income, so the room is at most the conversion's alone, which needs
  // no tax priced; with no benefits left to tax, that one stands.
  return largestConversion(
    income.within(limit, convertible),
    (c) => income.ordinary(c, saleGainsAt(c)) <= limit,
  );
}
