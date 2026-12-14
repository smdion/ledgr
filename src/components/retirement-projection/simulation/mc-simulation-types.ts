import type { DollarBasis } from "@/lib/config/enum-values";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc";

/** The inputs computeSimulation reports it ran with. */
export type SimulationInputs = Extract<
  RouterOutputs["projection"]["computeSimulation"],
  { simulationInputs: unknown }
>["simulationInputs"];

/** One asset class's return/volatility override, as the query takes it. */
export type AssetClassOverride = NonNullable<
  RouterInputs["projection"]["computeSimulation"]["assetClassOverrides"]
>[number];

/** In the dollars the page shows (`simulationDollars`), so nothing here is deflated again. */
export type OutcomeDistribution = {
  dollarMode: DollarBasis;
  medianEndBalance: number;
  p5EndBalance: number;
  terminalBalance: {
    p10: number;
    p25: number;
    median: number;
    p75: number;
    p90: number;
  };
  sustainableWithdrawalPV: { p25: number; p75: number };
  computeTimeMs: number;
};
