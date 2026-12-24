/** A working year's flows, in order: contributions, the gap draw, growth, goal draws. */
import type { EngineAccumulationYear } from "../types/projection-result";
import type {
  PreYearSetup,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";
import { brokerageGoalDraws } from "./goal-draws";
import { yearGapDraw } from "../gap-year-draw";
import type { sizeYearContributions } from "./year-contributions";
import {
  creditYearLumpSums,
  distributeYearContributions,
} from "./contribution-credits";
import { workingYearIncome, workingYearWages } from "./working-year-wages";
import { recordTaxYear, wholeTaxYear } from "./whole-tax-year";
import { settle } from "./settle";
import { growYear } from "./year-growth";
import { shareOfYearReturn } from "./stated-need";
import { yearTaxRates } from "../bracket-growth";
import { growYearTaxTables } from "./year-tax-tables";
import { gainsYearOf } from "./work-pay";

/** The year's contributions credited and spread to each account, the gap
 *  year's draw, the year's growth and the brokerage withdrawals and goals. */
export function runWorkingYearFlows(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  setup: PreYearSetup,
  terms: {
    yearIndex: number;
    config: EngineAccumulationYear["config"];
    sized: ReturnType<typeof sizeYearContributions>;
  },
) {
  const { yearIndex, config, sized } = terms;
  const { year, returnRate } = setup;
  const {
    indAccounts: individualAccounts,
    indKey: individualKey,
    indParentCat: individualParentCategory,
    firstYearFraction,
  } = ctx;
  const {
    activeEmployerMatchByParentCat: activeEmployerMatchByParentCategory,
    indBalance: individualBalance,
    indBasis: individualBasis,
    brokBasis: brokerageBasis,
    specToAccount,
    accountsWithSpecs,
  } = state;
  const { slots, rampAmount, proRate, lateYearCut } = sized;
  const { overflow, contributionSpecs, gapNeed, routeWarnings } = sized;

  creditYearLumpSums(config, ctx, state);
  const {
    indContributions: individualContributions,
    indMatch: individualMatch,
    indIntentional: individualIntentional,
    indOverflow: individualOverflow,
    indRamp: individualRamp,
  } = distributeYearContributions(
    contributionSpecs,
    sized.cappedAmounts,
    individualAccounts,
    individualKey,
    individualBalance,
    brokerageBasis,
    slots,
    individualParentCategory,
    specToAccount,
    accountsWithSpecs,
    sized.specCuts,
    proRate,
    sized.useRealContributions,
    overflow,
    rampAmount,
    activeEmployerMatchByParentCategory,
    individualBasis,
  );
  settle(ctx, state, "accumulation.contributions");
  const { gapRun, gapDraw } = yearGapDraw(ctx, state, gapNeed, routeWarnings);
  settle(ctx, state, "accumulation.gapDraw");
  const wages = workingYearWages(
    ctx,
    setup,
    { slots, proRate, lateYearCut },
    sized.wagesBefore,
  );
  const income = wholeTaxYear(
    workingYearIncome(wages, gapRun?.income),
    // RMD and one-time expense money stays whole; a working year converts nothing.
    {
      share: proRate,
      saleGains: 0,
      ...(gapRun?.wholeMoney ?? { rmdAdded: 0, portfolioRmd: 0 }),
    },
    ctx.input.filingStatus,
  );

  // The year's growth, pro-rated in year 0 (UD-01).
  const effectiveReturn =
    yearIndex === 0
      ? shareOfYearReturn(returnRate, firstYearFraction)
      : returnRate;
  const individualGrowth = growYear(ctx, state, effectiveReturn, false);
  settle(ctx, state, "accumulation.growth");

  // The sales' gains are taxed on the year's income, and its record holds them whole.
  const rates = ctx.input.decumulationDefaults.distributionTaxRates;
  const pricedOn = () =>
    gainsYearOf(
      ctx,
      {
        taxRates: yearTaxRates(rates, year),
        tables: growYearTaxTables(ctx, state, year, setup.age),
      },
      income ?? workingYearIncome(0),
    );
  const planned = (ctx.input.brokerageWithdrawals ?? []).filter(
    (w) => w.year === year,
  );
  const sold = brokerageGoalDraws(
    ctx,
    state,
    { year, planned, pricedOn },
    routeWarnings,
  );
  const { goalWithdrawals, brokerageWithdrawals } = sold;
  const recorded = sold.income ?? income;
  if (recorded && (income || recorded.realizedGains > 0))
    recordTaxYear(state, year, recorded);
  settle(ctx, state, "accumulation.goalDraws");
  // Nothing writes between the goal draws and the year's close, which reads
  // the rows.
  settle(ctx, state, "accumulation.beforeReconcile");
  return {
    individualContributions,
    individualMatch,
    individualIntentional,
    individualOverflow,
    individualRamp,
    individualGrowth,
    gapRun,
    gapDraw,
    effectiveReturn,
    goalWithdrawals,
    brokerageWithdrawals,
  };
}
