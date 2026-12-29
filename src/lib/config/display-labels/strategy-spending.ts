import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import type { BudgetUse } from "@/lib/config/withdrawal-strategies";

/** What a strategy does with the Retirement budget, worded to follow the strategy's name. */
const BUDGET_USE_WORDS: Record<BudgetUse, string> = {
  year_one_and_later:
    "spends your Retirement budget; a Budget change replaces it from its year on",
  year_one:
    "spends your Retirement budget in year 1, then grows it with inflation less its decline rate",
  before_rmd_age:
    "spends your Retirement budget until required withdrawals begin, then sizes spending from your balance",
  reference:
    'sizes spending from your balance; your Retirement budget is what "vs budget" and Coast FIRE measure against',
};

/** A strategy's name, then what it does with the Retirement budget (no closing stop). */
export const strategyBudgetUse = (name: string, use: BudgetUse) =>
  `${name} ${BUDGET_USE_WORDS[use]}`;

/** How a strategy grows spending after year 1 when the Spending raise doesn't. */
export const NO_RAISE_WORDS: Record<
  Exclude<BudgetUse, "year_one_and_later">,
  string
> = {
  year_one: "grows with inflation less its decline rate",
  before_rmd_age:
    "grows with inflation until required withdrawals begin, then is sized from your balance",
  reference: "is sized from your balance",
};

/** What cutting spending does for how long money lasts: often, never always. */
export const STRATEGY_LASTING_NOTE =
  "Strategies that cut spending after losses often last longer, but not in every household.";

/** The long-horizon tip: what to lower to spend less, by how the strategy reads the budget. */
export function longHorizonTip(
  years: number,
  strategy: string,
  use: BudgetUse,
  param = "the strategy's rate",
): string {
  const params = `${param} on ${RETIREMENT_PROFILE_PLACE}`;
  const knob =
    use === "reference"
      ? params
      : use === "before_rmd_age"
        ? `your Retirement budget, then ${params}`
        : "your Retirement budget";
  return `Your projection spans ${years} years — longer than the classic 30-year 4% rule. Early retirees often need to spend less: for ${strategy}, lower ${knob}.`;
}
