/** A retirement year's planned withdrawals and savings goals, drawn from Portfolio money in their year. */
import type { RepricedFlow } from "./conversion-year-reprice";
import { brokerageGoalDraws } from "./goal-draws";
import type {
  DecumulationYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";
import { recordRetiredTaxYear, retiredWholeYear } from "./whole-tax-year";
import { gainsYearOf } from "./work-pay";

/** The year's planned withdrawals, then its goals, drawn from the Portfolio brokerages after the
 *  year's own draw and tax. Each sale's gain is stacked on the year's whole tax year, recorded then
 *  with the gains. Retirement money never pays one or its tax: what they can't cover is drawn short. */
export function retiredGoalDraws(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  thisYear: DecumulationYear,
  flow: RepricedFlow,
) {
  const { year } = thisYear;
  const before = retiredWholeYear(ctx, thisYear, flow);
  const pricedOn = () => gainsYearOf(ctx, thisYear, before.income);
  const terms = { year, pricedOn };
  const sold = brokerageGoalDraws(ctx, state, terms, flow.route.routeWarnings);
  const income = sold.income ?? before.income;
  const { goalWithdrawals, brokerageWithdrawals } = sold;
  return {
    taxYear: recordRetiredTaxYear(state, year, { ...before, income }),
    onRow: {
      ...(goalWithdrawals.length > 0
        ? { brokerageGoalWithdrawals: goalWithdrawals }
        : {}),
      ...(brokerageWithdrawals.length > 0 ? { brokerageWithdrawals } : {}),
    },
  };
}
