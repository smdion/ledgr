/**
 * Tax estimation: effective rate, bracket caps for bracket-filling, taxable SS and the tax of
 * routed slots. The SS gross-up loop lives in withdrawal-solver.ts to avoid an import cycle.
 */
import type { TaxBuckets } from "../accounts/account-balances.types";
import type { DecumulationSlot } from "./types/routing";
import { roundToCents, sumBy } from "../../utils/math";
import { isTaxedAsGains } from "../../config/account-types";
import { scheduleDGainsTax } from "@/lib/pure/tax/ltcg";
import { NO_SALE, sellSlots, type SaleShare } from "./brokerage-basis";
import { MAX_EFFECTIVE_TAX_RATE } from "../../constants";
import {
  ssTaxThresholdsFor,
  SS_TAX_TIER1_INCLUSION_RATE,
  SS_TAX_TIER2_INCLUSION_RATE,
} from "../../config/ss-tax";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import { incomeTaxOn, type RateTableRow } from "@/lib/pure/tax/rate-tables";

// ---------------------------------------------------------------------------
// Tax bracket estimator — computes effective tax rate on traditional withdrawals
// ---------------------------------------------------------------------------

/**
 * Effective federal rate on gross ordinary income (Traditional + taxable SS): the rate table's tax
 * on it less `standardDeduction` (undefined subtracts nothing), scaled by `taxMultiplier`. The rate
 * is against GROSS income, as callers multiply it back.
 */
export function estimateEffectiveTaxRate(
  grossOrdinaryIncome: number,
  brackets: readonly RateTableRow[],
  taxMultiplier: number = 1.0,
  standardDeduction: number = 0,
): number {
  if (grossOrdinaryIncome <= 0) return 0;
  const { tax } = incomeTaxOn(
    grossOrdinaryIncome - standardDeduction,
    brackets,
  );
  // cap sanity check — gross denominator
  return Math.min(
    (tax * taxMultiplier) / grossOrdinaryIncome,
    MAX_EFFECTIVE_TAX_RATE,
  );
}

/**
 * Largest gross income within `targetRate`: the first higher bracket's threshold plus the
 * standard deduction, used as a gross withdrawal cap. Infinity when no bracket exceeds it.
 */
export function incomeCapForMarginalRate(
  targetRate: number,
  brackets: readonly RateTableRow[],
  standardDeduction: number = 0,
): number {
  const above = brackets.find((b) => b.rate > targetRate);
  return above ? above.threshold + standardDeduction : Infinity;
}

// ---------------------------------------------------------------------------
// Social Security taxation — IRS provisional income formula (Phase 2)
// ---------------------------------------------------------------------------

/** Taxable Social Security by the IRS 3-tier provisional income formula (other income + half of
 *  SS + tax-exempt interest): 0% below tier 1, up to 50% to tier 2, up to 85% above. */
export function computeTaxableSS(
  ssIncome: number,
  otherTaxableIncome: number,
  filingStatus: ReturnFilingStatus,
  taxExemptInterest: number = 0,
): number {
  if (ssIncome <= 0) return 0;

  const thresholds = ssTaxThresholdsFor(filingStatus);

  // IRS Pub 915: provisional income includes tax-exempt interest (e.g. municipal bonds)
  const provisionalIncome =
    otherTaxableIncome +
    SS_TAX_TIER1_INCLUSION_RATE * ssIncome +
    taxExemptInterest;

  if (provisionalIncome <= thresholds.tier1) {
    return 0;
  }

  // Tier 1 → Tier 2: up to 50% of SS is taxable
  const tier1Excess = Math.min(
    provisionalIncome - thresholds.tier1,
    thresholds.tier2 - thresholds.tier1,
  );
  let taxable = Math.min(
    SS_TAX_TIER1_INCLUSION_RATE * tier1Excess,
    SS_TAX_TIER1_INCLUSION_RATE * ssIncome,
  );

  // Above tier 2: up to 85% of SS is taxable
  if (provisionalIncome > thresholds.tier2) {
    const tier2Excess = provisionalIncome - thresholds.tier2;
    taxable = Math.min(
      taxable + SS_TAX_TIER2_INCLUSION_RATE * tier2Excess,
      SS_TAX_TIER2_INCLUSION_RATE * ssIncome,
    );
  }

  return roundToCents(Math.max(0, taxable));
}

/** Taxable SS for a priced year: provisional income (Pub 915 line 3) counts wages, Traditional draws, taxable
 *  Roth growth, realized gains and `beside`: a Roth conversion (IRC § 408A(d)(3)) and its tax sale's gains. */
export function taxableSSFor(
  ssIncome: number,
  wages: number,
  priced: Pick<
    ComputeTaxFromSlotsResult,
    "totalTraditionalWithdrawal" | "rothTaxableGrowth" | "brokerageGainsPortion"
  >,
  filingStatus: ReturnFilingStatus,
  beside: number,
): number {
  return computeTaxableSS(
    ssIncome,
    wages +
      priced.totalTraditionalWithdrawal +
      priced.rothTaxableGrowth +
      priced.brokerageGainsPortion +
      beside,
    filingStatus,
  );
}

// ---------------------------------------------------------------------------
// Tax cost from a completed set of withdrawal slots
// ---------------------------------------------------------------------------

interface ComputeTaxFromSlotsInput {
  /** The routed withdrawal, from any of withdrawal-routing/'s route*
   *  functions — real execution or a candidate estimate, this function
   *  doesn't care which. */
  slots: DecumulationSlot[];
  /** Taxable Social Security for this year (already resolved by the caller). */
  taxableSS: number;
  /** Current balances by tax bucket — only afterTax/afterTaxBasis are read,
   *  for the brokerage basis-ratio split. */
  balances: Pick<TaxBuckets, "afterTax" | "afterTaxBasis">;
  /** Basis ÷ balance of the brokerage money withdrawn (the Retirement
   *  brokerages' own, brokerage-basis.ts), uncapped: average cost takes it
   *  out. Omitted: the aggregate ratio from `balances`. */
  brokerageBasisRatio?: number;
  /** Authoritative totals when the caller already tracks them (post-RMD in decumulation-year.ts),
   *  so no sub-cent drift from re-summing. Omit to derive from slots (withdrawal-solver.ts). */
  totalTraditionalWithdrawal?: number;
  totalRothWithdrawal?: number;
  /** Growth in non-qualified Roth distributions this year (`splitRothWithdrawalForTax`):
   *  ordinary income. 0 taxes the whole Roth withdrawal at `taxRates.roth`. */
  rothTaxableGrowth: number;
  /** Early-withdrawal penalty (`computeEarlyWithdrawalPenalty`): an excise, kept out of
   *  `actualTaxableIncome` and `taxCost` (which mean income tax only). */
  penaltyCost: number;
  /** The brokerage withdrawal's tax when the caller has re-priced it (the
   *  post-conversion recompute in decumulation-year.ts, where a Roth
   *  conversion raised the LTCG stacking base). Omitted: computed here. */
  brokerageTaxCostOverride?: number;
  taxRates: {
    traditionalFallbackRate: number;
    roth: number;
    brokerage: number;
    taxBrackets?: RateTableRow[];
    taxMultiplier?: number;
    ltcgBrackets: Record<string, { threshold: number | null; rate: number }[]>;
    /** Converts `actualTaxableIncome` (gross) to the taxable income the LTCG
     *  lookup below uses (`scheduleDGainsTax`); omitted subtracts nothing. */
    standardDeduction?: number;
  };
  filingStatus: ReturnFilingStatus | null | undefined;
}

export interface ComputeTaxFromSlotsResult {
  taxCost: number;
  /** `taxCost` before its one rounding: what a difference of two taxes is taken from. */
  unroundedTaxCost: number;
  actualTraditionalRate: number;
  /** `totalTraditionalWithdrawal + rothTaxableGrowth + taxableSS`: this year's ordinary income
   *  before LTCG stacking. Read this rather than re-deriving it. */
  actualTaxableIncome: number;
  /** Return-of-basis portion of the after-tax sale (tax-free); 0 with no sale. */
  brokerageBasisPortion: number;
  /** Taxable-gains portion of the after-tax sale. */
  brokerageGainsPortion: number;
  /** Each taxed-as-gains slot's share of the sale, in slot order (none with no sale). */
  sale: readonly SaleShare[];
  /** Tax on the brokerage withdrawal alone (subset of taxCost), in cents: its own line. */
  brokerageTaxCost: number;
  /** Tax on taxable Social Security (subset of taxCost) at the withdrawals' average ordinary rate.
   *  Owed regardless of withdrawals, so `withdrawalTaxCost` leaves it out. */
  ssTaxCost: number;
  totalTraditionalWithdrawal: number;
  totalRothWithdrawal: number;
  /** The taxed-as-gains slots' draws: the after-tax sale, when after-tax money holds any. */
  brokerageWithdrawal: number;
  /** Echoes `input.rothTaxableGrowth` — the portion of
   *  `totalRothWithdrawal` taxed as ordinary income this year. */
  rothTaxableGrowth: number;
  /** `totalRothWithdrawal - rothTaxableGrowth`, taxed at `taxRates.roth` (0 by default); exposed
   *  so callers don't re-derive a rounded component. */
  rothTaxFreePortion: number;
  /** Echoes `input.penaltyCost`. NOT included in `taxCost`
   *  — a separate output field for the same reason it's a separate input
   *  (see `ComputeTaxFromSlotsInput.penaltyCost`'s docblock). */
  penaltyCost: number;
}

/**
 * Tax cost of a routed set of slots: one path for the real year and withdrawal-solver.ts's
 * estimateWithdrawalTaxCost loop.
 */
export function computeTaxFromSlots(
  input: ComputeTaxFromSlotsInput,
): ComputeTaxFromSlotsResult {
  const { slots, taxableSS, balances, taxRates, filingStatus } = input;

  const totalTraditionalWithdrawal =
    input.totalTraditionalWithdrawal ??
    roundToCents(sumBy(slots, (s) => s.traditionalWithdrawal));
  const totalRothWithdrawal =
    input.totalRothWithdrawal ??
    roundToCents(sumBy(slots, (s) => s.rothWithdrawal));
  const basisSlots = slots.filter((s) => isTaxedAsGains(s.category));
  const brokerageWithdrawal = sumBy(basisSlots, (s) => s.withdrawal);
  // Non-qualified Roth growth is ordinary income: it enters
  // actualTaxableIncome before bracket/LTCG stacking.
  const rothTaxableGrowth = roundToCents(input.rothTaxableGrowth);
  const rothTaxFreePortion = roundToCents(
    totalRothWithdrawal - rothTaxableGrowth,
  );

  const actualTaxableIncome =
    totalTraditionalWithdrawal + rothTaxableGrowth + taxableSS;
  const actualTraditionalRate =
    taxRates.taxBrackets && taxRates.taxBrackets.length > 0
      ? estimateEffectiveTaxRate(
          actualTaxableIncome,
          taxRates.taxBrackets,
          taxRates.taxMultiplier,
          taxRates.standardDeduction,
        )
      : taxRates.traditionalFallbackRate;

  // Basis slots sell from one after-tax bucket at average cost; only the gain is taxable
  let brokerageTaxCost = 0;
  const sellsBrokerage = brokerageWithdrawal > 0 && balances.afterTax > 0;
  const sold = sellsBrokerage
    ? sellSlots(
        basisSlots,
        input.brokerageBasisRatio ?? balances.afterTaxBasis / balances.afterTax,
      )
    : NO_SALE;
  const brokerageBasisPortion = sold.basisPortion;
  const brokerageGainsPortion = sold.gainsPortion;
  if (input.brokerageTaxCostOverride !== undefined) {
    brokerageTaxCost = roundToCents(input.brokerageTaxCostOverride);
  } else if (sellsBrokerage) {
    // Gains stack on ordinary income across 0%/15%/20%, at most their cost at
    // ordinary rates (line 25). `actualTaxableIncome` is gross, as the
    // rate above takes it; the gains tax takes the deduction off first.
    brokerageTaxCost = filingStatus
      ? roundToCents(
          scheduleDGainsTax(
            actualTaxableIncome,
            brokerageGainsPortion,
            filingStatus,
            taxRates,
            estimateEffectiveTaxRate,
          ),
        )
      : roundToCents(brokerageGainsPortion * taxRates.brokerage);
  }

  // Taxable Social Security is ordinary income, owed at the average rate above (no brackets: the
  // fallback rate, 0 in simple mode). The sum is rounded once; the gains' tax is already in cents.
  const ssTax = taxableSS * actualTraditionalRate;
  const unroundedTaxCost =
    totalTraditionalWithdrawal * actualTraditionalRate +
    rothTaxableGrowth * actualTraditionalRate +
    rothTaxFreePortion * taxRates.roth +
    brokerageTaxCost +
    ssTax;

  return {
    taxCost: roundToCents(unroundedTaxCost),
    unroundedTaxCost,
    actualTraditionalRate,
    actualTaxableIncome,
    brokerageBasisPortion,
    brokerageGainsPortion,
    sale: sold.shares,
    brokerageTaxCost,
    ssTaxCost: roundToCents(ssTax),
    totalTraditionalWithdrawal,
    totalRothWithdrawal,
    brokerageWithdrawal,
    rothTaxableGrowth,
    rothTaxFreePortion,
    penaltyCost: roundToCents(input.penaltyCost),
  };
}
