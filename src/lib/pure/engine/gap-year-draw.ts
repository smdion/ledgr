/**
 * A working year's draw: in a year a job-holder isn't working, spending − (pay + SS −
 * contributions − tax); in any working year, each owner's RMD, taken first (UD-04), and its
 * one-time expenses. Sized, routed, followed to each account and priced by the retirement year's draw.
 */
import type { GapYearDraw } from "./types/gap-year-draw";
import type { OneTimeExpenseDraw } from "./types/year-overrides";
import type { IncomeBeside } from "./draw-cost";
import { incomeBeyond, oneTimeExpenseDraw } from "./one-time-expenses";
import type { WorkingYearRmd } from "./types/rmd";
import type { GapYearNeed } from "./gap-year-need";
import { roundToCents, sumBy } from "../../utils/math";
import { SHORTFALL_MATERIALITY } from "../../constants";
import type { ProjectionReason } from "../../config/projection-notes";
import { resolveDecumulationConfig } from "./override-resolution";
import { scopedBalances } from "./balance-utils";
import type { computeTaxFromSlots } from "./tax-estimation";
import { floorParts } from "./category-slices";
import { retirementBrokerageBasisRatio } from "./brokerage-basis";
import { reinvestRmdExcess } from "./balance-deduction";
import {
  computeNonRetirementExclusion,
  computeWithdrawalEligibility,
} from "@/lib/pure/accounts/eligibility";
import type { BasisDraw } from "@/lib/pure/accounts/roth-basis-tracking";
import type { EligibilityRecord } from "@/lib/pure/accounts/eligibility";
import type {
  DrawYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./projection-year-handlers/types";
import type { IncomeBesideWages } from "@/lib/pure/tax/year-income";
import type { YearPart } from "./projection-year-handlers/whole-tax-year";
import { estimateYearDraw } from "./projection-year-handlers/draw-estimate";
import {
  priceYearTax,
  takeYearDraw,
} from "./projection-year-handlers/draw-flow";
import { withPortfolioRmd } from "./projection-year-handlers/portfolio-rmd";
import { refreshViews } from "./projection-year-handlers/settle";
import { qcdStep, yearRmdFloor } from "./projection-year-handlers/year-rmd-qcd";

/** Each account's part of the draw, for the year's account rows. Not on
 *  the year row itself (Maps don't serialize). */
export type GapYearAccounts = {
  withdrawal: Map<string, number>;
  draws: Map<string, BasisDraw>;
  /** Each Roth part's taxable growth (`splitRothWithdrawalForTax`). */
  rothTax: Map<string, { taxableGrowth: number }>;
  eligibility: EligibilityRecord | undefined;
};

/** A working year's draw: a gap year's row (`draw`), the RMDs taken (`rmd`), each account's part,
 *  the income beside wages (the draw's streams and Social Security) as its IRMAA tax year reads
 *  it, the RMD and one-time expense money that stays whole in it (`wholeMoney`), and its notes. */
export type GapYearRun = {
  draw: GapYearDraw | null;
  rmd: WorkingYearRmd | null;
  accounts: GapYearAccounts | null;
  income: IncomeBesideWages;
  wholeMoney: Omit<YearPart, "share" | "saleGains">;
  warnings: ProjectionReason[];
  /** The year row's one-time expense field (one-time-expenses.ts); in a gap year `draw` holds
   *  the spending part of the draw only. */
  oneTime?: { oneTimeExpense: OneTimeExpenseDraw };
};

/** Below this a gap or retirement year counts as funded: rounding, not a
 *  shortfall (SHORTFALL_MATERIALITY). */
export function shortfallFloor(need: number): number {
  const { minimum, shareOfNeed } = SHORTFALL_MATERIALITY;
  return Math.max(minimum, need * shareOfNeed);
}

/** Whether a gap year's unmet need is a shortfall: at or over its floor.
 *  A retirement year's test is `unmetNeedMaterial`. */
export function gapUnmetNeedMaterial(
  gap: Pick<GapYearDraw, "need" | "unmetNeed">,
): boolean {
  return gap.unmetNeed >= shortfallFloor(gap.need);
}

const NO_RMD_MONEY = { rmdAdded: 0, portfolioRmd: 0 };

export function runGapYearDraw(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  sized: GapYearNeed,
): GapYearRun {
  const { figures, wages, taxOnIncome, gapYear } = sized;
  const config = resolveDecumulationConfig(
    sized.year,
    ctx.input.decumulationDefaults,
    ctx.sortedDecumulationOverrides,
  );
  // Each owner's RMD is taken before the need is tested: it is owed whatever the need.
  const rmds = workingYearRmds(ctx, state, sized, config);
  // A household that doesn't draw in gap years takes only its RMDs.
  const drawsNeed = ctx.input.gapYearDraws !== false;
  const need = sized.need < shortfallFloor(sized.need) ? 0 : sized.need;
  // A one-time expense is always paid: the no-draw choice cuts the gap year's spending only.
  const { expense } = sized;
  if (!rmds && expense === 0 && (need === 0 || !drawsNeed)) {
    const noDraw = {
      need,
      withdrawal: 0,
      taxCost: 0,
      unmetNeed: 0,
      spendingCut: need,
      ...figures,
      slots: [],
    };
    const draw = gapYear ? noDraw : null;
    const income = besideWages(sized);
    return { draw, rmd: null, accounts: null, income, ...NO_RMD, warnings: [] };
  }

  // The pay's tax is its own; the draw pays the tax it adds.
  const payAlone = { wages, portfolioRmd: 0, taxAlone: taxOnIncome };
  const pricing = {
    taxRates: sized.taxRates,
    tables: sized.tables,
    ssIncome: figures.ssIncome,
  };
  const pay = rmds
    ? withPortfolioRmd(ctx, state, { ...pricing, pay: payAlone }, rmds)
    : payAlone;
  // The year's facts as the draw reads them, after the QCD and the Portfolio parts' RMD.
  const drawYear = gapDrawYear(ctx, state, sized, config);
  const asks = { need, expense, drawsNeed, pay, rmds };
  const sizing = sizeGapDraw(ctx, state, drawYear, asks);
  const { drawNeedAfterTax, taxEstimate, spendingAlone, oneTime } = sizing;
  const targetWithdrawal =
    drawsNeed || expense > 0 ? taxEstimate.targetWithdrawal : 0;
  const drawNeed = { targetWithdrawal, taxEstimate, pay, ssSurplus: 0 };
  const taken = takeYearDraw(ctx, state, drawYear, drawNeed, rmds);
  const { slots, routeWarnings } = taken.route;
  const { drawn } = taken;
  const flow = { ...taken, need: drawNeed };
  const settled = priceYearTax(ctx, state, drawYear, flow).cost;
  // Each account's draw (on copies) lands; the RMD's money past the need and cost is reinvested.
  for (const [k, v] of drawn.ledger.indBalance) state.indBalance.set(k, v);
  for (const [k, v] of drawn.ledger.brokBasis) state.brokBasis.set(k, v);
  for (const [k, v] of drawn.ledger.indBasis) state.indBasis.set(k, v);
  const excess =
    rmds &&
    reinvestRmdExcess(
      config.rmdExcessHandling,
      {
        ...taken.rmd,
        afterTaxNeed: drawNeedAfterTax,
        ssSurplus: 0,
        cost: settled,
      },
      ctx.indAccounts,
      state.indBalance,
      ctx.indKey,
      state.brokBasis,
    );
  floorParts(ctx, state);

  // What the draw delivers pays the spending need first, then the one-time expense.
  const { totalWithdrawal } = taken.rmd;
  const expensePart = oneTimeExpenseDraw(expense, {
    spending: spendingAlone,
    targetWithdrawal,
    withdrawal: totalWithdrawal,
    delivered: totalWithdrawal - settled.totalCost,
  });
  const withdrawal = totalWithdrawal - expensePart.withdrawal;
  const cost = settled.totalCost - expensePart.taxCost;
  const expensePaid = expense - expensePart.unmetNeed;
  const delivered = totalWithdrawal - settled.totalCost - expensePaid;
  const short = roundToCents(Math.max(0, need - delivered));
  const accounts: GapYearAccounts = {
    withdrawal: drawn.decumulationIndWithdrawal,
    draws: drawn.basisDraws,
    rothTax: drawn.rothTaxSplit.byKey,
    eligibility: drawYear.eligibility,
  };
  const draw: GapYearDraw = {
    need,
    withdrawal,
    taxCost: cost,
    unmetNeed: drawsNeed ? short : 0,
    spendingCut: drawsNeed ? 0 : short,
    ...figures,
    slots,
  };
  const rmd: WorkingYearRmd | null = rmds &&
    excess && {
      amount: taken.rmd.rmdAmount,
      byPerson: rmds.owed.rmdByPerson ?? [],
      qcdAmount: rmds.qcd.totalQcd,
      shortfallAmount: taken.rmd.rmdShortfallAmount,
      excessAmount: excess.rmd,
      reinvested: excess.rmdReinvested,
    };
  return {
    draw: gapYear ? draw : null,
    rmd,
    accounts,
    income: besideWages(sized, settled),
    wholeMoney: {
      rmdAdded: taken.rmd.rmdAdded,
      portfolioRmd: pay.portfolioRmd,
      ...oneTime,
    },
    warnings: routeWarnings,
    ...(expense > 0 ? { oneTime: { oneTimeExpense: expensePart } } : {}),
  };
}

/** No RMD money in the year's tax year. */
const NO_RMD = { wholeMoney: NO_RMD_MONEY };

/** The year's RMDs, when an owner owes one: the QCDs from each owner's IRAs (the views refreshed
 *  after them), then what's left of each RMD as the Traditional draws routing takes first. */
function workingYearRmds(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  sized: GapYearNeed,
  config: ReturnType<typeof resolveDecumulationConfig>,
) {
  const { owed, year, age } = sized;
  if ((owed.rmdByPerson ?? []).length === 0) return null;
  const qcd = qcdStep(ctx, state, year, config);
  refreshViews(ctx, state);
  const nonRetirement = computeNonRetirementExclusion(
    ctx.indAccounts,
    state.indBalance,
    ctx.indKey,
  );
  const floor = yearRmdFloor(ctx, state, { age, nonRetirement }, owed, qcd);
  return { owed, qcd, ...floor };
}

/** The year's draw sized for its spending and its expense together, and what the spending asks
 *  for alone: a second sizing, only in a year with both. */
function sizeGapDraw(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  drawYear: DrawYear,
  year: {
    need: number;
    expense: number;
    drawsNeed: boolean;
    pay: IncomeBeside;
    rmds: ReturnType<typeof workingYearRmds>;
  },
) {
  const { need, expense, drawsNeed, pay, rmds } = year;
  const rmdFloor = rmds?.rmdFloor ?? [];
  const estimateFor = (afterTaxNeed: number, fixedGrossWithdrawal?: number) =>
    estimateYearDraw(ctx, state, drawYear, {
      afterTaxNeed,
      fixedGrossWithdrawal,
      pay,
      ssSurplus: 0,
      rmdFloor,
      rmdPins: rmds?.rmdPins,
    });
  // Beside an expense, a household that doesn't draw spends only what its RMDs deliver.
  const rmdDelivers = () => {
    const rmd = sumBy(rmdFloor, (s) => s.traditionalWithdrawal);
    const alone = estimateFor(0, rmd);
    const cost = alone.estimatedTax + alone.estimatedPenalty;
    return Math.max(0, alone.targetWithdrawal - cost);
  };
  const spendingNeed =
    drawsNeed || expense === 0 || need === 0
      ? need
      : roundToCents(Math.min(need, rmdDelivers()));
  const drawNeedAfterTax = spendingNeed + expense;
  const taxEstimate = estimateFor(drawNeedAfterTax);
  const alone =
    expense > 0 && spendingNeed > 0 ? estimateFor(spendingNeed) : null;
  const spendingAlone = alone
    ? { targetWithdrawal: alone.targetWithdrawal, delivered: spendingNeed }
    : { targetWithdrawal: 0, delivered: 0 };
  // With no gap-year draws, the spending's part is RMD money: whole in its tax year too.
  const yearly = drawsNeed ? alone : null;
  const oneTime =
    expense > 0 ? { oneTime: incomeBeyond(taxEstimate, yearly) } : {};
  return { drawNeedAfterTax, taxEstimate, spendingAlone, oneTime };
}

/** The year's facts as its draw reads them: the year's routing settings,
 *  eligibility and basis ratio, and its retirement money as the pool. */
function gapDrawYear(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  sized: GapYearNeed,
  config: ReturnType<typeof resolveDecumulationConfig>,
): DrawYear {
  const { indAccounts, indKey } = ctx;
  const { indBalance, indBasis, brokBasis } = state;
  const { year, age } = sized;
  const nonRetirement = computeNonRetirementExclusion(
    indAccounts,
    indBalance,
    indKey,
  );
  const pool = scopedBalances(state.balances, nonRetirement);
  return {
    year,
    age,
    config,
    eligibility: ctx.holdsRealAccount
      ? computeWithdrawalEligibility({
          year,
          indAccounts,
          indBalance,
          indKey,
          indBasis,
        })
      : undefined,
    // A working year doesn't convert, and its draw always pays its own tax.
    taxRates: {
      ...sized.taxRates,
      enableRothConversions: false,
      grossUpForTaxes: true,
    },
    tables: sized.tables,
    ssIncome: sized.figures.ssIncome,
    retirementBasisRatio: retirementBrokerageBasisRatio(
      indAccounts,
      indKey,
      indBalance,
      brokBasis,
    ),
    setup: { age, nonRetirement, totalBalance: pool.allAccountsBalance },
  };
}

/** The year's income beside wages: the draw's Traditional draws and the Portfolio parts' RMD,
 *  taxable Roth growth and gains, as its tax is priced, and its Social Security. */
function besideWages(
  sized: GapYearNeed,
  drawn?: {
    priced: ReturnType<typeof computeTaxFromSlots>;
    taxableSS: number;
    pay: { portfolioRmd: number };
  },
): IncomeBesideWages {
  const gross = sized.figures.ssIncome;
  if (!drawn)
    return {
      traditionalDraws: 0,
      rothTaxableGrowth: 0,
      realizedGains: 0,
      socialSecurity: { gross, taxable: sized.taxableSsOn(sized.wages) },
    };
  const { priced, taxableSS, pay } = drawn;
  return {
    traditionalDraws: roundToCents(
      priced.totalTraditionalWithdrawal + pay.portfolioRmd,
    ),
    rothTaxableGrowth: priced.rothTaxableGrowth,
    realizedGains: priced.brokerageGainsPortion,
    socialSecurity: { gross, taxable: taxableSS },
  };
}

/** A gap year's spending and any year's RMDs, drawn from the accounts before growth. */
export function yearGapDraw(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  gapNeed: GapYearNeed | null,
  routeWarnings: ProjectionReason[],
) {
  const gapRun = gapNeed ? runGapYearDraw(ctx, state, gapNeed) : null;
  if (gapRun) routeWarnings.push(...gapRun.warnings);
  return { gapRun, gapDraw: gapRun?.draw ?? null };
}
