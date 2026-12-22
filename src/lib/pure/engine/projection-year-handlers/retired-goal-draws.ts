/** A retirement year's savings goals, drawn from Portfolio money in their year. */
import type { RepricedFlow } from "./conversion-year-reprice";
import { brokerageGoalDraws } from "./goal-draws";
import type {
  DecumulationYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";
import { recordRetiredTaxYear, retiredWholeYear } from "./whole-tax-year";
import { gainsYearOf } from "./work-pay";

/** The year's goals, drawn from the Portfolio brokerages after the year's own draw and tax. Each
 *  sale's gain is stacked on the year's whole tax year, recorded then with the gains. Retirement
 *  money never pays a goal or its tax: a goal the brokerages can't cover is drawn short and warns. */
export function retiredGoalDraws(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  thisYear: DecumulationYear,
  flow: RepricedFlow,
) {
  const { year } = thisYear;
  const before = retiredWholeYear(ctx, thisYear, flow);
  const pricedOn = () => gainsYearOf(ctx, thisYear, before.income);
  // A planned withdrawal is a working year's only.
  const terms = { year, planned: [], pricedOn };
  const sold = brokerageGoalDraws(ctx, state, terms, flow.route.routeWarnings);
  const income = sold.income ?? before.income;
  const { goalWithdrawals } = sold;
  return {
    ...recordRetiredTaxYear(state, year, { ...before, income }),
    onRow:
      goalWithdrawals.length > 0
        ? { brokerageGoalWithdrawals: goalWithdrawals }
        : {},
  };
}
