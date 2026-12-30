// The Retirement projection table's own "?" tips, apart from the settings sections' tips
// (retirement-help.ts) so the Profiles page doesn't bundle them.

import type { WithdrawalRoutingMode } from "@/lib/config/withdrawal-routing";

/** The tax summary card's tip on lifetime tax by decade. */
export const TAX_BY_DECADE_TIP =
  "Each decade's share of lifetime tax paid, and that decade's own weighted effective rate — useful for spotting whether required withdrawals push later decades to a noticeably higher rate than your bracket-filled early retirement years.";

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
  info: "Notes on the year: months left in a part year, money over a limit, tax on withdrawals, and warnings.",
  caption:
    "Year-by-year retirement projection. Each row has the year, phase, salary, savings rate, contributions, and money in and out. Then come spending in retirement and its gap to the Retirement budget, balances, the total retirement balance, the Simulation median once run, and notes.",
};

/** The year table's two retirement-spending columns. */
export const SPENDING_COLUMNS = {
  group: "Spending in retirement",
  spending: "Spending",
  gap: "Gap to Retirement budget",
  spendingTip:
    "What the household spends that retirement year under your withdrawal strategy, with Social Security counted. In a year the money runs short, it's what the plan could pay. It's always the whole household's, whichever View is picked.",
  gapTip:
    "Spending less that year's Retirement budget. Plus: the strategy spends more than the budget. Minus: it spends less. Hover for the year's budget.",
  budgetFor: (year: number, budget: string) =>
    `Retirement budget for ${year}: ${budget}`,
};

/** The line above the year table: the first retirement year's budget, and what a strategy that
 *  sizes spending from the balance would spend. */
export const FIRST_YEAR_BUDGET_LINE = {
  budget: (year: number) => `Retirement budget in ${year}:`,
  aYear: "a year.",
  atThisBalance: "At this balance, the strategy would spend",
  tip: (year: number, dollars: string) =>
    `This balance is what the Fixed-return plan has when ${year}, your first retirement year, starts. Your withdrawal strategy sets that year's spending from it, with Social Security counted, not from the Retirement budget. Both amounts are for a full year, in ${dollars} dollars.`,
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
    "How withdrawals, taxes, required withdrawals, Roth conversions, and dynamic spending work during retirement.",
};
