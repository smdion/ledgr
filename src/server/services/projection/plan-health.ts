/** Projection Health for a built run: the facts it judges and its callouts. The page's
 *  projection response and the projection health reading both read it. */
import { runningStrategyKey } from "@/lib/config/stored-withdrawal-strategy";
import { buildAccumulationOrder } from "@/lib/pure/contributions/accumulation-order";
import { growingPay } from "@/lib/pure/retirement/growing-pay";
import { planHealthCallouts } from "@/lib/pure/retirement/plan-health-callouts";
import { computeCurrentStockAllocationPercent } from "@/lib/pure/simulation/stock-share";
import { growthAboveShipped } from "@/server/services/simulation/growth-model";
import type { prepareProjectionRun } from "./projection-run";

type Run = Awaited<ReturnType<typeof prepareProjectionRun>>;
type Payload = NonNullable<Run["payload"]>;

export function planHealthOf(data: Run["data"], payload: Payload) {
  const { settings, householdPerson, growthModel, baseEngineInput } = payload;
  const facts = {
    accumulationOrder: buildAccumulationOrder(payload.activeContribs),
    currentAge: payload.age,
    currentStockAllocationPercent: computeCurrentStockAllocationPercent(
      { mix: growthModel.mix, classBucketRows: data.classBucketRows },
      payload.age,
    ),
    growthAboveShipped: growthAboveShipped(growthModel, baseEngineInput),
    growingPay: growingPay(
      baseEngineInput,
      payload.salaryByPerson,
      payload.perPersonSettings,
    ),
  };
  return {
    ...facts,
    /** In the card's order. */
    callouts: planHealthCallouts({
      ...facts,
      inflationRate: parseFloat(settings.annualInflation),
      retirementHorizonYears:
        payload.planEndAge - payload.planWithdrawalsStartAge,
      hasBudgetLink: !!payload.accProfile?.id,
      hasSocialSecurity: Number(householdPerson.socialSecurityMonthly) > 0,
      runningStrategy: runningStrategyKey(settings.withdrawalStrategy),
    }),
  };
}
