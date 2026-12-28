/** What each figure of a plan what-if means: the saved plan's and the what-if's, at fixed
 *  returns, as the Retirement page's cards define them. */
import type { Meaning } from "@/server/tools/figures";

export const WHAT_IF_MEANINGS = {
  change: {
    label: "What-if",
    means:
      "The one change the what-if makes to the saved plan. Nothing is saved.",
    calculation: "RET-35",
  },
  holds: {
    label: "Projection holds",
    means:
      "Yes when retirement money lasts to the plan's end and every year's spending is met, at fixed returns.",
    glossary: "Fixed returns vs Simulation",
    calculation: "SIM-10",
  },
  failureYear: {
    label: "Fails in",
    means:
      "The first year the Projection can't fund spending, at fixed returns.",
    calculation: "SIM-10",
  },
  retirementYear: {
    label: "Nest Egg at Retirement year",
    means:
      "The year withdrawals start: when the last person with a job retires.",
  },
  nestEgg: {
    label: "Nest Egg at Retirement",
    means:
      "Retirement money at the retirement age, at fixed returns, in today's dollars.",
  },
  endBalance: {
    label: "End Balance",
    means:
      "Retirement money at the plan's last year, at fixed returns, in today's dollars.",
  },
} satisfies Record<string, Meaning>;
