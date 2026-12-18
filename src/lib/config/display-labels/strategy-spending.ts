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

/** How a strategy grows spending after year 1 when the Spending raise doesn't. */
export const NO_RAISE_WORDS: Record<
  Exclude<BudgetUse, "year_one_and_later">,
  string
> = {
  year_one: "grows with inflation less its decline rate",
  before_rmd_age:
    "grows with inflation until the RMD age, then is sized from your balance",
  reference: "is sized from your balance",
};

/** Why the Initial Withdrawal Rate sets no strategy's spending, and what it does set. */
export const INITIAL_RATE_REASON =
  "No withdrawal strategy reads this rate. It sets the FI target, Relocation's targets and the Initial Rate view.";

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
