/** What a later year draws, for RMD smoothing: the plan's own spending rule, stepped forward. */
import { safeDivide } from "../../../utils/math";
import { getStrategyMeta } from "@/lib/config/withdrawal-strategies";
import type { NonRetirementExclusion } from "@/lib/pure/accounts/eligibility";
import { spendingGrowsByRaise } from "@/lib/pure/retirement/strategy-spending";
import { scopedBalances } from "../balance-utils";
import { resolveReturnRateForAge } from "../growth-application";
import { retirementSpendingGrowth } from "../inflation-path";
import type { SpendingCrossYearState } from "../types/spending-strategy";
import { sizeStrategyYear } from "./strategy-year";
import type {
  DecumulationYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

/** The household's draw `yearsOn` years after this one, from this year's whole-year `draw` once the
 *  year's draws have settled. A strategy on the raise grows it by the raise, its guardrails aside.
 *  Any other is stepped forward by its own rule, on a copy of its state. */
export function laterNeedOf(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  thisYear: DecumulationYear,
  draw: number,
  nonRetirement: NonRetirementExclusion,
): (yearsOn: number) => number {
  const { input, activeStrategy, activeStrategyParams: params } = ctx;
  const inflation = ctx.planInflationRate;
  if (spendingGrowsByRaise(getStrategyMeta(activeStrategy).spendingRule)) {
    const growth = retirementSpendingGrowth({
      inflationRate: inflation,
      postRetirementRaise: ctx.validatedPostRetirementRaise,
    });
    return (yearsOn) => {
      let need = draw;
      for (let n = 1; n < yearsOn; n++) need *= 1 + growth;
      return need;
    };
  }

  const { year, age, setup } = thisYear;
  const yearIndex = year - input.asOfDate.getFullYear();
  const today = state.projectedExpenses;
  // A trial's prices to this year, then the plan's rate: its later inflation isn't known yet.
  const pricesNow = ctx.inflation.growth(yearIndex);
  const grownSinceStart = ctx.inflation.shockedGrowthBetween(
    yearIndex - state.spendingState.decumulationYearCount + 1,
    yearIndex,
  );

  const sizeYear = (
    yearsOn: number,
    balance: number,
    crossYearState: SpendingCrossYearState,
  ) => {
    const grown = Math.pow(1 + inflation, yearsOn);
    const at = { year: year + yearsOn, balance, prices: pricesNow * grown };
    const result = sizeStrategyYear(ctx, state, at, {
      projectedExpenses: today,
      effectiveInflation: inflation,
      cpiInflation: inflation,
      cpiGrowthSinceStart:
        grownSinceStart === null ? null : grownSinceStart * grown,
      hasBudgetOverride: false,
      expenseEndingFactor: 1,
      crossYearState,
    });
    const amount = result.projectedExpenses;
    // A withdrawal-sized amount is the draw. Spending is drawn in this year's proportion.
    const need =
      result.amountKind === "portfolio_withdrawal" && params.ssInAmount !== true
        ? amount
        : draw * safeDivide(amount, today, 0);
    return { amount, need, updatedState: result.updatedState };
  };

  // Each year's balance after its draw, and the rule's state then, from this year on.
  const after = [
    {
      balance: scopedBalances(state.balances, nonRetirement).retirementBalance,
      crossYearState: {
        ...state.spendingState,
        priorYearSpending: today,
        priorYearReturn: setup.returnRate,
      },
    },
  ];
  return (yearsOn) => {
    for (let n = after.length; n < yearsOn; n++) {
      const last = after[n - 1]!;
      const rate = resolveReturnRateForAge(ctx.returnRateMap, age + n);
      const balance = last.balance * (1 + rate);
      const sized = sizeYear(n, balance, last.crossYearState);
      after.push({
        balance: Math.max(0, balance - sized.need),
        crossYearState: {
          ...last.crossYearState,
          ...sized.updatedState,
          priorYearSpending: sized.amount,
          priorYearReturn: rate,
          decumulationYearCount: last.crossYearState.decumulationYearCount + 1,
        },
      });
    }
    // The balance smoothing sizes the RMD on: the prior year's, with no growth since its draw.
    const prior = after[yearsOn - 1]!;
    return sizeYear(yearsOn, prior.balance, prior.crossYearState).need;
  };
}
