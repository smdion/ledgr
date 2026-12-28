// The Retirement projection table's own "?" tips, apart from the settings sections' tips
// (retirement-help.ts) so the Profiles page doesn't bundle them.

import type { WithdrawalRoutingMode } from "@/lib/config/withdrawal-routing";

/** The tax summary card's tip on lifetime tax by decade. */
export const TAX_BY_DECADE_TIP =
  "Each decade's share of lifetime tax paid, and that decade's own weighted effective rate — useful for spotting whether RMDs push later decades to a noticeably higher rate than your bracket-filled early retirement years.";

/** The year table's column tips and its screen-reader caption. */
export const PROJECTION_COLUMN_TIPS = {
  phase:
    "SAVE: you are still working, and money goes in. HOLD: saving has stopped. DRAW: money comes out in retirement. + DRAW: pay doesn't cover the year's spending, so accounts also pay out that year.",
  rate: (withMatch: boolean) =>
    withMatch
      ? "Your contributions plus employer match, as a share of gross salary."
      : "Your contributions as a share of gross salary. Employer match isn't counted.",
  balance:
    "Retirement money at year end, in every tax type. Portfolio savings aren't counted.",
  info: "Notes on the year: months left in a part year, money over a limit sent to brokerage, tax on withdrawals, and warnings.",
  caption:
    "Year-by-year retirement projection. Each row has the year, phase, salary, savings rate, contributions, and money in and out. Then come balances, the total retirement balance, the Simulation median once run, and notes.",
};

/** The decumulation row's tip on its effective tax rate. */
export function effectiveRateTip(routingMode: WithdrawalRoutingMode): string {
  const rates =
    "Eff. rate = tax on the withdrawal / total withdrawal (tax on Social Security is shown apart). Traditional, and Roth growth beyond basis: your average income tax rate that year. Brokerage gains: the capital-gains rate.";
  return routingMode === "bracket_filling"
    ? `${rates} Once at the bracket cap, the engine picks whichever's cheaper that year.`
    : rates;
}

/** The projection methodology panels' tips. */
export const METHODOLOGY_TIPS = {
  accumulation:
    "How salary, contributions, IRS limits, employer matches, and routing work during working years.",
  decumulation:
    "How withdrawals, taxes, RMDs, Roth conversions, and dynamic spending work during retirement.",
  validation:
    "How the engine is validated against published research, IRS tax law, and mathematical invariants.",
};
