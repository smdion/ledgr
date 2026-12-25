/** What each figure of the stress test reading means, in Projection Health's words. */
import { FIRST_YEAR_RATE_TIP } from "@/lib/config/display-labels/withdrawal";
import type { Meaning } from "@/server/tools/figures";

const ROW =
  "Its row names the run: the plan as it is, or a stress row that moves every growth rate by the same points at every age, with inflation, pay and withdrawals kept.";

export const STRESS_TEST_MEANINGS = {
  growthLow: {
    label: "Growth rate (lowest)",
    means: `The lowest growth rate the row's run uses at any age. ${ROW}`,
    calculation: "SIM-20",
  },
  growthHigh: {
    label: "Growth rate (highest)",
    means: `The highest growth rate the row's run uses at any age. ${ROW}`,
    calculation: "SIM-20",
  },
  firstYearRate: {
    label: "First-year rate",
    means: `${FIRST_YEAR_RATE_TIP} ${ROW}`,
    calculation: "SIM-20",
  },
  nestEgg: {
    label: "Nest egg (today's $)",
    means: `The row's run's balance at retirement, at the plan's inflation, as the Retirement page shows the nest egg. ${ROW}`,
    calculation: "SIM-20",
  },
} satisfies Record<string, Meaning>;
