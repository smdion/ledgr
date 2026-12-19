// The dashboard Retirement card's words for its retirement figures, apart from the
// display-labels index so the other pages don't bundle them.
import { THE_FIXED_RETURN_PLAN } from "./retirement-projection";
import { SUSTAINABLE_WITHDRAWAL_LABEL } from "./withdrawal";
import { SIMULATION_RUN_LABELS } from "./simulation-runs";

export const RETIREMENT_CARD_TEXT = {
  withdrawal: SUSTAINABLE_WITHDRAWAL_LABEL,
  lastRun: SIMULATION_RUN_LABELS.lastRun,
  withdrawalHelp: (strategy: string, varies: boolean) =>
    varies
      ? `${strategy} strategy — withdrawal varies year to year. This is your first retirement year's withdrawal in today's dollars: spending less Social Security, plus the tax on the withdrawal.`
      : "Your first retirement year's withdrawal in today's dollars: spending less Social Security, plus the tax on the withdrawal. Does not account for volatility — see Simulation on the Retirement page for a realistic range.",
  coastFireHelp: `The earliest age at which you can stop contributing and still fund every retirement year of the projection. The first retirement year's spending must also cover your Retirement budget. 'Already Coast' means you could stop today. Until the Simulation runs (Retirement page, Projection Health), this is ${THE_FIXED_RETURN_PLAN}'s answer alone, at expected returns. Once it runs, this is the later of the two answers, as on the Retirement card.`,
} as const;
