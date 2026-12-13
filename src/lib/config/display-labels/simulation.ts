// The Simulation panel's rows that name the fixed-return plan, apart from the display-labels
// index so the pages without the panel don't bundle them.
import {
  FIXED_RETURN_PLAN,
  THE_FIXED_RETURN_PLAN,
} from "./retirement-projection";

/** The panel's inflation row. */
export const YOUR_INFLATION_ROW = {
  label: `Your Inflation (${FIXED_RETURN_PLAN}, and the Simulation's centre)`,
  tip: `Your yearly inflation rate: ${THE_FIXED_RETURN_PLAN} grows by it every year, and each Simulation trial varies around it. Typical: the Fed targets 2%; the US average has been about 3%.`,
} as const;
