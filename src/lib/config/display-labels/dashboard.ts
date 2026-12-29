// The dashboard Retirement card's words for its retirement figures and the dashboard cards'
// tips, apart from the display-labels index so the other pages don't bundle them.
import {
  COAST_FIRE_ALREADY,
  THE_FIXED_RETURN_PLAN,
} from "./retirement-projection";
import {
  FIRST_YEAR_WITHDRAWAL_BASIS,
  FIRST_YEAR_WITHDRAWAL_LABEL,
} from "./withdrawal";
import { SIMULATION_RUN_LABELS } from "./simulation-runs";
import type { Remedy } from "./remedy";

/** The setup wizard's step: only an admin sees the wizard, so anyone else reads who can. */
export const FINISH_SETUP: Remedy = {
  gate: "admin",
  how: "Finish the setup steps above.",
  what: "finish setting up Ledgr",
};

/** The dashboard cards' tips. */
export const DASHBOARD_TIPS = {
  netWorth:
    "Your accounts, cash, home value and other assets, less your mortgage and other debts. Market uses the home's estimated value; Cost Basis uses what you paid plus improvements.",
  checkup:
    "Key financial health indicators. Green means on track, yellow needs attention, red needs action.",
  effectiveRate:
    "Federal income tax as a share of AGI (salary + bonus minus pre-tax money) — the same way your tax history is figured. FICA isn't included; it's its own line.",
  marginalRate:
    "Tax rate on your next dollar of income. This is the bracket your top earnings fall into.",
  growth:
    "What $1 invested today could be worth at retirement at your projection's average return — the longer it grows, the more compounding does.",
};

/** The linked balances card's breakdown button, by how it groups balances. */
export const LINKED_BALANCE_ROLLUP_LABELS = {
  category: "category",
  institution: "institution",
  account: "account",
} as const;

/** What a feed's close date says about where it came from, by its basis. */
export const FEED_CLOSE_BASIS_TEXT = {
  proven: "close",
  learned: "close (est.)",
  assumed: "close (assumed)",
  reported: "",
} as const;

/** The linked balances card's tip. */
export const LINKED_BALANCE_TIP =
  "Each account at the latest market close: your snapshot, or an institution's report once it's from a later close, moved forward by each fund's own price where needed (an estimate; never saved). Daily moves are what each close's prices did to your funds — dated by the market close, not by when Ledgr synced — with money paid in or out shown beside them.";

export const RETIREMENT_CARD_TEXT = {
  withdrawal: FIRST_YEAR_WITHDRAWAL_LABEL,
  lastRun: SIMULATION_RUN_LABELS.lastRun,
  withdrawalHelp: (strategy: string, varies: boolean) =>
    varies
      ? `${strategy} strategy — withdrawal varies year to year. This is your first retirement year's withdrawal in today's dollars: ${FIRST_YEAR_WITHDRAWAL_BASIS}.`
      : `Your first retirement year's withdrawal in today's dollars: ${FIRST_YEAR_WITHDRAWAL_BASIS}. Does not account for market swings — see Simulation on the Retirement page for a realistic range.`,
  coastFireHelp: `The earliest age at which you can stop contributing and still fund every retirement year of the projection. The first retirement year's spending must also cover your Retirement budget. '${COAST_FIRE_ALREADY}' means you could stop today. Until the Simulation runs (the Coast FIRE card's Run, on the Retirement page's Projection tab), this is ${THE_FIXED_RETURN_PLAN}'s answer alone, at expected returns. Once it runs, this is the later of the two answers, as on the Retirement card.`,
} as const;
