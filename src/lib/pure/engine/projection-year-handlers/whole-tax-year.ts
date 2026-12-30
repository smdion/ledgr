/** A year's income as the whole tax year later years read, and its record. */
import { roundToCents } from "../../../utils/math";
import { taxableSSFor } from "../tax-estimation";
import { yearlyDraw, yearlyRate } from "@/lib/pure/retirement/yearly-rate";
import type { ConversionYear } from "../conversion-income";
import type { DrawIncome } from "../types/withdrawal-solver";
import { premiumYearHasEnrollee } from "../conversion-irmaa-cap";
import { withSaleGains } from "../year-gains-tax";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import type { YearIncome } from "@/lib/pure/tax/year-income";
import { irmaaTaxYear, type IrmaaTaxYear } from "./irmaa-lookback";
import type {
  DecumulationYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

/** The plan's part of the year (year 0's months left; else 1), and the money in its income that is
 *  whole: the Traditional money an RMD drew beyond the routed draw, the Portfolio parts' RMD beside
 *  the draw, the gains a conversion's tax sale realizes, and a one-time expense's part of the draw. */
export type YearPart = {
  share: number;
  rmdAdded: number;
  portfolioRmd: number;
  saleGains: number;
  /** What the year's one-time expenses add to its draw's income; absent with none. */
  oneTime?: DrawIncome;
};

const NO_ONE_TIME: DrawIncome = {
  traditionalDraws: 0,
  rothTaxableGrowth: 0,
  realizedGains: 0,
};

/** The priced retirement year's streams the income reads (DecumulationFlow's). */
type PricedFlow = {
  rmd: { totalTraditionalWithdrawal: number; rmdAdded: number };
  priced: {
    cost: { pay: { wages: number; portfolioRmd: number } };
    taxFromSlots: { rothTaxableGrowth: number };
    taxableSS: number;
  };
  parts: { brokerageGainsPortion: number };
  need: { oneTime: { income: DrawIncome } | null };
};

/** A conversion and the year's taxable benefits with it (performRothConversion's). */
type Converted = {
  rothConversionAmount: number;
  taxableSSWithConversion: number;
};

/** The year's income as priced, by stream, with its conversion and the
 *  benefits it makes taxable: what its MAGI readings and the year's history read. */
export function pricedYearIncome(
  thisYear: Pick<DecumulationYear, "ssIncome">,
  flow: Omit<PricedFlow, "need">,
  conversion: Converted,
): YearIncome {
  return {
    wages: flow.priced.cost.pay.wages,
    traditionalDraws:
      flow.rmd.totalTraditionalWithdrawal + flow.priced.cost.pay.portfolioRmd,
    rothTaxableGrowth: flow.priced.taxFromSlots.rothTaxableGrowth,
    rothConversions: conversion.rothConversionAmount,
    realizedGains: flow.parts.brokerageGainsPortion,
    socialSecurity: {
      gross: thisYear.ssIncome,
      taxable: conversion.taxableSSWithConversion,
    },
  };
}

/** A retirement year's part: its `planShare`, 1 (its income as it is) after year 0 and in a split
 *  year 0, whose wages are the tax year's (`yearWorkPay`); and the RMD money a whole year keeps as
 *  it is: the routed draw's top-up and the Portfolio-parented parts' RMD. */
const retiredPart = (
  { setup }: Pick<DecumulationYear, "setup">,
  flow: Pick<PricedFlow, "rmd" | "priced" | "need">,
  saleGains: number,
): YearPart => ({
  oneTime: flow.need.oneTime?.income,
  share: setup.workShare > 0 ? 1 : setup.planShare,
  rmdAdded: flow.rmd.rmdAdded,
  portfolioRmd: flow.priced.cost.pay.portfolioRmd,
  saleGains,
});

/** A retirement year's whole tax year (`income`). A year with no whole year (`whole` false) keeps
 *  its months left. */
export function retiredWholeYear(
  ctx: Pick<ProjectionContext, "input">,
  thisYear: Pick<DecumulationYear, "setup">,
  flow: Pick<PricedFlow, "rmd" | "priced" | "need"> & {
    repriced: { income: YearIncome; saleGains: number };
  },
): { income: YearIncome; whole: boolean } {
  const { income, saleGains } = flow.repriced;
  const part = retiredPart(thisYear, flow, saleGains);
  const whole = wholeTaxYear(income, part, ctx.input.filingStatus);
  return whole ? { income: whole, whole: true } : { income, whole: false };
}

/** Records any year's whole tax year for later years (the next year's senior
 *  deduction, IRMAA two years on). */
export function recordTaxYear(
  state: Pick<ProjectionLoopState, "taxYears">,
  year: number,
  wholeYear: YearIncome,
): void {
  state.taxYears.set(year, wholeYear);
}

/** A retirement year's income before its conversion (that conversion's tax sale and the benefits it
 *  makes taxable left out too), as a whole tax year; a year with no whole year, its months left. */
function yearBeforeConversion(
  { input }: Pick<ProjectionContext, "input">,
  thisYear: Pick<DecumulationYear, "setup" | "ssIncome">,
  flow: PricedFlow,
): YearIncome {
  const priced = pricedYearIncome(thisYear, flow, {
    rothConversionAmount: 0,
    taxableSSWithConversion: flow.priced.taxableSS,
  });
  const part = retiredPart(thisYear, flow, 0);
  return wholeTaxYear(priced, part, input.filingStatus) ?? priced;
}

/** The year's own income as IRMAA reads it when the plan has no year two back: the year before its
 *  conversion, whose premium is two years on, with the `gains` of its planned sales. */
export function ownIrmaaTaxYear(
  ctx: Pick<ProjectionContext, "input">,
  thisYear: Pick<DecumulationYear, "setup" | "ssIncome" | "year">,
  flow: PricedFlow,
  gains: number,
): IrmaaTaxYear {
  const { filingStatus } = ctx.input;
  const income = yearBeforeConversion(ctx, thisYear, flow);
  return irmaaTaxYear(
    thisYear.year,
    gains > 0 ? withSaleGains({ income, filingStatus }, gains) : income,
  );
}

/** The conversion's IRMAA cap terms, when on and someone is on Medicare in the premium year two
 *  years on (the only one that reads this year): its brackets and this year's record before the
 *  conversion, its whole tax year. */
export function irmaaCapTerms(
  ctx: Pick<ProjectionContext, "input">,
  thisYear: Pick<DecumulationYear, "setup" | "ssIncome" | "year" | "tables">,
  flow: PricedFlow,
) {
  const { input } = ctx;
  const on =
    (input.irmaaAwareRothConversions ?? input.enableIrmaaAwareness) &&
    premiumYearHasEnrollee(input, thisYear.year);
  if (!on) return undefined;
  const brackets = thisYear.tables.grownIrmaaBracketsForCap;
  return { brackets, year: irmaaCapYear(ctx, thisYear, flow) };
}

/** The year before its conversion as the conversion's IRMAA cap reads it:
 *  its whole tax year, the premium two years on reads that year's record. */
function irmaaCapYear(
  ctx: Pick<ProjectionContext, "input">,
  thisYear: Pick<DecumulationYear, "setup" | "ssIncome">,
  flow: PricedFlow,
): ConversionYear {
  const whole = yearBeforeConversion(ctx, thisYear, flow);
  return {
    wages: whole.wages,
    totalTraditionalWithdrawal: whole.traditionalDraws,
    rothTaxableGrowth: whole.rothTaxableGrowth,
    brokerageGainsPortion: whole.realizedGains,
    socialSecurity: whole.socialSecurity,
    filingStatus: ctx.input.filingStatus,
  };
}

/** `income` as a whole tax year: draws, gains and Social Security ÷ `share`; an RMD, a one-time
 *  expense's draw, a conversion, its tax sale's gains and wages (a year's already) as they are;
 *  taxable Social Security re-derived (Pub 915). With no months: a worked or expense year's own. */
export function wholeTaxYear(
  income: YearIncome,
  { share, rmdAdded, portfolioRmd, saleGains, oneTime }: YearPart,
  filingStatus: ReturnFilingStatus | null | undefined,
): YearIncome | undefined {
  if (share >= 1) return income;
  if (share <= 0) return income.wages > 0 || oneTime ? income : undefined;
  const rate = (amount: number) => roundToCents(yearlyRate(amount, share));
  // What happens once in the year stays whole; the rest is a rate.
  const once = oneTime ?? NO_ONE_TIME;
  const wholeDraws = portfolioRmd + once.traditionalDraws;
  const wholeGains = saleGains + once.realizedGains;
  const drawn = income.traditionalDraws - wholeDraws;
  const traditionalDraws = roundToCents(
    yearlyDraw({
      totalWithdrawal: drawn,
      targetWithdrawal: drawn - rmdAdded,
      proRateFraction: share,
    }) + wholeDraws,
  );
  const rothTaxableGrowth = roundToCents(
    rate(income.rothTaxableGrowth - once.rothTaxableGrowth) +
      once.rothTaxableGrowth,
  );
  const realizedGains = roundToCents(
    rate(income.realizedGains - wholeGains) + wholeGains,
  );
  const gross = rate(income.socialSecurity.gross);
  const priced = {
    totalTraditionalWithdrawal: traditionalDraws,
    rothTaxableGrowth,
    brokerageGainsPortion: realizedGains,
  };
  const { rothConversions } = income;
  const taxable = filingStatus
    ? taxableSSFor(gross, income.wages, priced, filingStatus, rothConversions)
    : rate(income.socialSecurity.taxable);
  return {
    wages: income.wages,
    traditionalDraws,
    rothConversions,
    rothTaxableGrowth,
    realizedGains,
    socialSecurity: { gross, taxable },
  };
}
