import type { SpendingRule } from "@/lib/config/withdrawal-strategies";

/** How a strategy's spending reads the Retirement budget and its Budget changes: every year, in
 *  year 1 only, until the RMD age, or only as the reference (retirementBudgetUse). */
export type BudgetUse =
  "year_one_and_later" | "year_one" | "before_rmd_age" | "reference";

/** What a strategy does with the Retirement budget, worded to follow the strategy's name. */
export const BUDGET_USE_WORDS: Record<BudgetUse, string> = {
  year_one_and_later:
    "spends your Retirement budget; a Budget change replaces it from its year on",
  year_one:
    "spends your Retirement budget in year 1, then grows it with inflation less its decline rate",
  before_rmd_age:
    "spends your Retirement budget until the RMD age, then sizes spending from your balance",
  reference:
    'sizes spending from your balance; your Retirement budget is what "vs budget" and Coast FIRE measure against',
};

/** The Simulation's rate tip. No strategy reads this rate to compute spending; year 1 of the
 *  rest (not own_percent or formula) spends the Retirement budget. */
export function rateTipFor(
  strategy: string,
  { yearOne, laterYears }: SpendingRule,
): string {
  return yearOne === "formula"
    ? `Reference rate only — ${strategy} computes withdrawals from the IRS RMD factor, not this rate.`
    : yearOne === "own_percent"
      ? `Reference rate only — ${strategy} computes withdrawals as a percentage of your portfolio balance directly (see Strategy Params for its actual rate), not this field.`
      : `Reference rate only — used to estimate the "years to FI" figure elsewhere. Your actual spending is driven by the Retirement budget${yearOne === "budget_anchor" ? ", adjusted by guardrails" : laterYears === "inflation" ? " and its own annual decline schedule" : ""}, not this rate.`;
}

/** The long-horizon tip: what to lower to spend less, by how the strategy reads the budget. */
export function longHorizonTip(
  years: number,
  strategy: string,
  use: BudgetUse,
  param = "the strategy's rate",
): string {
  const params = `${param} in Strategy Params`;
  const knob =
    use === "reference"
      ? params
      : use === "before_rmd_age"
        ? `your Retirement budget, then ${params}`
        : "your Retirement budget";
  return `Your projection spans ${years} years — longer than the classic 30-year 4% rule. Early retirees often need to spend less: for ${strategy}, lower ${knob}.`;
}
