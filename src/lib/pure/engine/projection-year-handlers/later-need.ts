/** What later years draw and grow by, for RMD smoothing: the plan's own spending rule, stepped forward. */
import { safeDivide } from "../../../utils/math";
import { getStrategyMeta } from "@/lib/config/withdrawal-strategies";
import type { NonRetirementExclusion } from "@/lib/pure/accounts/eligibility";
import { spendingGrowsByRaise } from "@/lib/pure/retirement/strategy-spending";
import { yearlyRate } from "@/lib/pure/retirement/yearly-rate";
import { scopedBalances } from "../balance-utils";
import { loanPaymentsDue } from "../expense-endings";
import { resolveReturnRateForAge } from "../growth-application";
import { retirementSpendingGrowth } from "../inflation-path";
import { socialSecurityForYear } from "../social-security-income";
import type { LaterYears } from "../rmd-smoothing";
import { shareOfYearReturn } from "./stated-need";
import { sizeStrategyYear, strategyYearSpending } from "./strategy-year";
import type { yearNeed } from "./year-need";
import type {
  DecumulationYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

const WHOLE_YEAR = { spendingShare: 1, planShare: 1 };

/** The household's draw and return in each year after this one, once this year's draws have
 *  settled and before it grows. A strategy on the raise grows this year's spending by the raise,
 *  its guardrails aside. Any other is stepped forward by its own rule, on a copy of its state. */
export function laterYearsOf(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  thisYear: DecumulationYear,
  recurring: Pick<
    ReturnType<typeof yearNeed>,
    "targetWithdrawal" | "ssSurplus" | "lumpSums"
  >,
  nonRetirement: NonRetirementExclusion,
): LaterYears {
  const { input } = ctx;
  const { year, age, setup } = thisYear;
  const yearIndex = year - input.asOfDate.getFullYear();
  // A trial's prices to this year, then the plan's rate: its later inflation isn't known yet.
  const pricesNow = ctx.inflation.growth(yearIndex);
  const pricesIn = (yearsOn: number) =>
    pricesNow * Math.pow(1 + ctx.planInflationRate, yearsOn);

  // A trial's own returns aren't known yet either, this year's included.
  const rates = input.forecastReturns ?? ctx.returnRateMap;
  const rateIn = (yearsOn: number) =>
    resolveReturnRateForAge(rates, age + yearsOn);
  const returnIn = (yearsOn: number) =>
    yearsOn === 0
      ? shareOfYearReturn(rateIn(0), setup.planShare)
      : rateIn(yearsOn);

  // This year's draw and what paid beside it (Social Security, and a lump sum no later year has),
  // at a whole year's rate.
  const funded = yearlyRate(
    recurring.targetWithdrawal +
      recurring.lumpSums.toNeed +
      thisYear.ssIncome -
      recurring.ssSurplus,
    setup.spendingShare,
  );
  /** The draw when spending is `growth` times this year's: what Social Security leaves of it. */
  const drawBesideSs = (yearsOn: number, growth: number) => {
    const prices = pricesIn(yearsOn);
    const later = socialSecurityForYear(
      input,
      year + yearsOn,
      prices,
      WHOLE_YEAR,
    );
    return Math.max(0, funded * growth - later.ssIncome);
  };

  const { spendingRule } = getStrategyMeta(ctx.activeStrategy);
  const paymentsIn = (yearsOn: number) =>
    setup.source.spendingSource === "budget"
      ? loanPaymentsDue(input.expenseEndings, "decumulation", year + yearsOn)
      : 0;
  const nextNeed = spendingGrowsByRaise(spendingRule)
    ? raisedNeed(ctx, state, paymentsIn, drawBesideSs)
    : steppedNeed(ctx, state, thisYear, {
        paymentsIn,
        balance: scopedBalances(state.balances, nonRetirement)
          .retirementBalance,
        pricesIn,
        rateIn,
        returnIn,
        drawBesideSs,
      });
  // Each year's need once, in order: a later one is stepped from those before it.
  const needs: number[] = [];
  const needIn = (yearsOn: number) => {
    while (needs.length < yearsOn) needs.push(nextNeed(needs.length + 1));
    return needs[yearsOn - 1]!;
  };
  return { needIn, returnIn };
}

type DrawBesideSs = (yearsOn: number, growth: number) => number;
type PaymentsIn = (yearsOn: number) => number;

/** Each year's draw with spending on the raise, its loan payments flat until each ends. */
function raisedNeed(
  ctx: ProjectionContext,
  state: Pick<ProjectionLoopState, "projectedExpenses">,
  paymentsIn: PaymentsIn,
  drawBesideSs: DrawBesideSs,
) {
  const raise = retirementSpendingGrowth({
    inflationRate: ctx.planInflationRate,
    postRetirementRaise: ctx.validatedPostRetirementRaise,
  });
  return (yearsOn: number) => {
    const raised = Math.pow(1 + raise, yearsOn);
    // What the raise would have added to the payments, or a payoff takes away, comes off.
    const paymentsOff = paymentsIn(0) * raised - paymentsIn(yearsOn);
    return drawBesideSs(
      yearsOn,
      raised - safeDivide(paymentsOff, state.projectedExpenses, 0),
    );
  };
}

/** Each year's draw by the strategy's own rule. Asked in order: each call steps the retirement
 *  money (`balance`, this year's after its draw) and the rule's state on by a year. */
function steppedNeed(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  { year }: DecumulationYear,
  ahead: Record<"pricesIn" | "rateIn" | "returnIn", (n: number) => number> & {
    balance: number;
    paymentsIn: PaymentsIn;
    drawBesideSs: DrawBesideSs;
  },
) {
  const inflation = ctx.planInflationRate;
  const yearIndex = year - ctx.input.asOfDate.getFullYear();
  const today = state.projectedExpenses;
  const grownSinceStart = ctx.inflation.shockedGrowthBetween(
    yearIndex - state.spendingState.decumulationYearCount + 1,
    yearIndex,
  );
  let { balance } = ahead;
  let crossYearState = { ...state.spendingState, priorYearSpending: today };

  return (yearsOn: number) => {
    balance *= 1 + ahead.returnIn(yearsOn - 1);
    crossYearState.priorYearReturn = ahead.rateIn(yearsOn - 1);
    const at = {
      year: year + yearsOn,
      balance,
      prices: ahead.pricesIn(yearsOn),
    };
    const loanPayments = ahead.paymentsIn(yearsOn);
    const sized = sizeStrategyYear(ctx, state, at, {
      projectedExpenses: state.growing.spending,
      loanPayments,
      effectiveInflation: inflation,
      cpiInflation: inflation,
      cpiGrowthSinceStart:
        grownSinceStart === null
          ? null
          : grownSinceStart * Math.pow(1 + inflation, yearsOn),
      hasBudgetOverride: false,
      crossYearState,
    });
    const amount = strategyYearSpending(sized, loanPayments);
    // A withdrawal-sized amount is the draw, Social Security on top of it.
    const need =
      sized.amountKind === "portfolio_withdrawal" &&
      ctx.activeStrategyParams.ssInAmount !== true
        ? amount
        : ahead.drawBesideSs(yearsOn, safeDivide(amount, today, 0));
    balance = Math.max(0, balance - need);
    crossYearState = {
      ...crossYearState,
      ...sized.updatedState,
      priorYearSpending: amount,
      decumulationYearCount: crossYearState.decumulationYearCount + 1,
    };
    return need;
  };
}
