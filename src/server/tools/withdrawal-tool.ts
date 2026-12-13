/** The chat's withdrawal tool: the withdrawal reading for today's saved plan. It reads the
 *  last Simulation run and never starts one. */
import { z } from "zod/v4";
import { WITHDRAWAL_ABSENT } from "@/lib/config/display-labels/withdrawal";
import type { WithdrawalReading } from "@/lib/pure/retirement/withdrawal-reading";
import {
  notReady,
  RETIREMENT_MEANINGS as M,
} from "@/server/readings/meanings/retirement-projection";
import { SIMULATION_MEANINGS as S } from "@/server/readings/meanings/simulation";
import { figure, planYearFigure } from "./figures";
import { defineTool } from "./registry";

/** Year 1's withdrawal at fixed returns, or why there's none. */
function yearOneOf({ yearOne }: WithdrawalReading) {
  if (!("absent" in yearOne)) {
    const { year, nominal, today } = yearOne;
    return figure({ year, nominal, today }, M.sustainableWithdrawal);
  }
  return yearOne.absent === "noSpendingYear"
    ? { ...yearOne, says: WITHDRAWAL_ABSENT.noSpendingYear }
    : yearOne;
}

/** The median of it over the last Simulation run, or why there's none. */
function simulatedOf({ simulated }: WithdrawalReading) {
  if ("absent" in simulated)
    return simulated.absent === "notConfigured"
      ? simulated
      : { ...simulated, says: WITHDRAWAL_ABSENT[simulated.absent] };
  return {
    median: figure({ today: simulated.today }, S.sustainableSpending),
    ranAt: figure(simulated.ranAt, S.ranAt),
  };
}

export const retirementWithdrawal = defineTool({
  name: "retirement_withdrawal",
  description:
    "Call this for any question about the sustainable withdrawal, or how much the household can withdraw in retirement, for today's saved plan. It gives two different figures: `sustainableWithdrawal` is year 1's withdrawal at fixed returns; `simulated` is the median of that figure over the last Simulation run (never started here). Name each by its `label`, never merge them, and call neither a safe or tested amount: retirement_verdict says whether the plan holds. Each figure carries its meaning in `means`.",
  input: z.strictObject({}),
  procedure: "projection.readings.getWithdrawal",
  // No input: the server builds the saved plan's.
  args: () => undefined,
  shape: (reading) => {
    const { yearOne } = reading;
    if ("absent" in yearOne && yearOne.absent === "notConfigured")
      return notReady(yearOne.why);
    return {
      ready: true as const,
      sustainableWithdrawal: yearOneOf(reading),
      ...(!("absent" in yearOne) && {
        firstSpendingYear: planYearFigure(yearOne, M.firstSpendingYear),
      }),
      simulated: simulatedOf(reading),
    };
  },
});
