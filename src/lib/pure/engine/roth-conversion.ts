/**
 * Roth conversions fill remaining bracket room, tax paid from brokerage. Runs after the year's draw
 * (RMD first), before growth; the conversion feeds the MAGI IRMAA reads.
 */
import type {
  TaxBuckets,
  AccountBalances,
} from "../accounts/account-balances.types";
import { roundToCents } from "../../utils/math";
import { conversionTaxCategory } from "../../config/account-types";
import { conversionCategoryShares } from "./conversion-categories";
import type { IrmaaBracket } from "../../config/irmaa-tables";
import { irmaaConversionCap } from "./conversion-irmaa-cap";
import {
  debitConvertedParts,
  payConversionTaxFromParts,
  type ConversionParts,
} from "./individual-accounts/conversion";
import type { RateTableRow } from "@/lib/pure/tax/rate-tables";
import {
  conversionOff,
  conversionRoomFor,
  convertiblePreTax,
} from "./conversion-room";
import { conversionTaxOf, type ConversionTaxTerms } from "./conversion-tax";
import {
  conversionIncome,
  largestConversion,
  type ConversionYear,
} from "./conversion-income";
import type { NonRetirementExclusion } from "@/lib/pure/accounts/eligibility";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";

export interface RothConversionInput {
  enableRothConversions: boolean | undefined;
  taxBrackets: RateTableRow[] | null | undefined;
  taxMultiplier?: number;
  /** Standard deduction for bracket room and conversion tax; undefined omits it, overstating
   *  income. */
  standardDeduction?: number;
  rothConversionTarget: number | undefined;
  rothBracketTarget: number | undefined;
  /** Total Traditional withdrawals this year (including RMD). */
  totalTraditionalWithdrawal: number;
  /** Social Security (gross, and taxable as priced before the conversion); work-month wages. */
  socialSecurity: { gross: number; taxable: number };
  wages: number;
  /** Brokerage capital gains portion (for MAGI computation). */
  brokerageGainsPortion: number;
  /** Non-qualified Roth growth income (taxFromSlots.rothTaxableGrowth): ordinary income, counted
   *  in this year's taxable income and MAGI before sizing the conversion. */
  rothTaxableGrowth: number;
  /** The IRMAA cap, when on: brackets grown to year N+2's vintage (`grownIrmaaBracketsForCap`), and
   *  the year before the conversion as its record reads it, a whole tax year (`irmaaCapYear`). */
  irmaa?: { brackets: Record<string, IrmaaBracket[]>; year: ConversionYear };
  filingStatus?: ReturnFilingStatus | null;
  /** Current tax buckets (read only). */
  balances: TaxBuckets;
  /** Per-category balances (read only). */
  accountBalance: AccountBalances;
  /** Portfolio-parented exclusion: caps the conversion source and tax-payment capacity to
   *  Retirement money. */
  nonRetirement: NonRetirementExclusion;
  /** The account parts the conversion and its tax move, their balances and basis. */
  parts: ConversionParts;
  /** What it adds past its ordinary tax, and its tax sale's gains (`conversionTaxOnTop`). */
  taxTerms: ConversionTaxTerms;
}

interface RothConversionResult {
  rothConversionAmount: number;
  /** All the tax the conversion adds to the year (`conversionTaxOf`). */
  rothConversionTaxCost: number;
  /** The gains its tax sale realizes. */
  saleGains: number;
  /** The year's taxable benefits with the conversion and its tax sale's gains. */
  taxableSSWithConversion: number;
  /** True when the IRMAA cap (`irmaa`) reduced this year's conversion; absent
   *  otherwise. Reporting only, no numeric effect. */
  rothConversionIrmaaCapped?: boolean;
  /** The conversion that fits the year, when Retirement brokerage couldn't pay its whole tax and
   *  less converted; absent otherwise. For the year's note. */
  fitsBeforeTax?: number;
}

/** Perform Roth conversions: move Traditional → Roth to fill remaining bracket
 *  room, the tax paid from brokerage, on the account parts only; the settled
 *  point after it gives the categories and the tax buckets. */
export function performRothConversion(
  input: RothConversionInput,
): RothConversionResult {
  const {
    enableRothConversions,
    taxBrackets,
    standardDeduction,
    totalTraditionalWithdrawal,
    socialSecurity: { taxable: taxableSS },
    rothTaxableGrowth,
    balances,
    accountBalance,
    nonRetirement,
    parts,
  } = input;
  // Brokerage: what it holds limits the conversion, and it pays the tax.
  const payingCategory = conversionTaxCategory();
  // Set at the IRMAA-cliff clamp below; `zero()` carries it on every later early
  // return (a conversion clamped to exactly $0 of headroom exits through it).
  let irmaaCapped = false;
  // A conversion raises provisional income: the benefits it makes taxable are its income too.
  const income = conversionIncome(input);
  const zero = (): RothConversionResult => ({
    rothConversionAmount: 0,
    rothConversionTaxCost: 0,
    saleGains: 0,
    taxableSSWithConversion: taxableSS,
    ...(irmaaCapped ? { rothConversionIrmaaCapped: true } : {}),
  });

  if (
    !enableRothConversions ||
    !taxBrackets ||
    taxBrackets.length === 0 ||
    balances.preTax <= 0
  ) {
    return zero();
  }

  // A conversion rate of 0 is off (conversionOff).
  const configTarget = input.rothConversionTarget;
  if (conversionOff(configTarget)) return zero();

  // This year's taxable income (wages, Traditional withdrawals, taxable SS,
  // non-qualified Roth growth): the room sizes from it.
  const yearTaxableIncome =
    input.wages + totalTraditionalWithdrawal + taxableSS + rothTaxableGrowth;
  // The year's tables and tax terms; the brackets as checked above.
  const pricing = { ...input, taxBrackets };
  const taxOf = conversionTaxOf(yearTaxableIncome, pricing, income);
  const saleGainsAt = (c: number) => taxOf(c).saleGains;
  // The room under the target's top, at most the Retirement-parented Traditional balance.
  const room = conversionRoomFor({
    configTarget,
    rothBracketTarget: input.rothBracketTarget,
    convertible: convertiblePreTax(balances, accountBalance, nonRetirement),
    yearTaxableIncome,
    income,
    saleGainsAt,
    taxBrackets,
    standardDeduction,
  });
  if (room == null || room <= 0) return zero();

  // IRMAA-aware cap: the conversion's MAGI stays below the next cliff.
  const fitsYear = irmaaConversionCap(input, room, saleGainsAt);
  irmaaCapped = fitsYear < room;
  if (fitsYear <= 0) return zero();

  // The tax is paid from Retirement brokerage money only, never Traditional or Roth; a short brokerage
  // shrinks the conversion. Brokerage is the one after-tax category: a second needs its own exclusion.
  const retirementOnlyAfterTax = roundToCents(
    balances.afterTax - nonRetirement.total[payingCategory],
  );
  const conversion = largestConversion(
    fitsYear,
    (c) => taxOf(c, retirementOnlyAfterTax).tax <= retirementOnlyAfterTax,
  );
  const taxUnpaid = conversion < fitsYear ? { fitsBeforeTax: fitsYear } : {};
  if (conversion <= 0) return { ...zero(), ...taxUnpaid };
  const { tax, saleGains } = taxOf(conversion);

  // Traditional → Roth on each category's parts, by Retirement-only balance;
  // the tax from the paying category's parts, by balance.
  debitConvertedParts(
    parts,
    conversionCategoryShares(accountBalance, conversion, nonRetirement),
  );
  payConversionTaxFromParts(parts, payingCategory, tax);

  return {
    rothConversionAmount: conversion,
    rothConversionTaxCost: tax,
    saleGains,
    taxableSSWithConversion: income.taxableSS(conversion + saleGains),
    ...(irmaaCapped ? { rothConversionIrmaaCapped: true } : {}),
    ...taxUnpaid,
  };
}
