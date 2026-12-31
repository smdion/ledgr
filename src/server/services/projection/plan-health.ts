/** Projection Health for a built run: the facts it judges and its callouts. The page's
 *  projection response and the projection health reading both read it. */
import { growingPay } from "@/lib/pure/retirement/growing-pay";
import { planHealthCallouts } from "@/lib/pure/retirement/plan-health-callouts";
import { computeCurrentStockAllocationPercent } from "@/lib/pure/simulation/stock-share";
import type { prepareProjectionRun } from "./projection-run";

type Run = Awaited<ReturnType<typeof prepareProjectionRun>>;
type Payload = NonNullable<Run["payload"]>;

export function planHealthOf(data: Run["data"], payload: Payload) {
  const { household, plan, baseEngineInput } = payload;
  const facts = {
    currentAge: household.age,
    currentStockAllocationPercent: computeCurrentStockAllocationPercent(
      { mix: plan.growthModel.mix, classBucketRows: data.classBucketRows },
      household.age,
    ),
    growingPay: growingPay(
      baseEngineInput,
      household.salaryByPerson,
      household.perPersonSettings,
    ),
  };
  return {
    ...facts,
    /** In the card's order. */
    callouts: planHealthCallouts({
      ...facts,
      inflationRate: parseFloat(plan.settings.annualInflation),
    }),
  };
}
