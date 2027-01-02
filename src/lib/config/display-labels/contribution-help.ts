// The Dashboard's deposit pace and the Taxes page's Roth IRA verdict and tips, apart from the
// display-labels index so the other pages don't bundle them.

/** Whether a contribution account's money is going in as set up, by its pace status. */
export const CONTRIBUTION_PACE_TEXT = {
  met: "Target met",
  on_pace: "On pace",
  differs: "Latest deposit differs",
  no_recent: "No recent deposit",
  estimated: "Estimated",
  no_plan: "",
} as const;

/** The pace status's hover, by its status. */
export const CONTRIBUTION_PACE_TITLES = {
  met: "Saved this year's full target already",
  on_pace: "The latest contribution matches today's setup",
  differs: "The latest contribution isn't what today's setup puts in",
  no_recent: "No contribution arrived in the last few months",
  estimated:
    "No deposits arrive to check, so contributions since the account's last update in Performance are estimated from your paycheck setup",
  no_plan: "",
} as const;

/** The Roth IRA verdict in a few words: the dashboard line when the advice asks nothing. */
export const ROTH_IRA_SHORT_VERDICTS = {
  direct: "Direct OK",
  tooClose: "Too close to call",
  backdoor: "Use backdoor",
} as const;

/** Where the Roth IRA view's investment income comes from, by its basis. */
export const ROTH_IRA_INCOME_BASIS_TEXT = {
  actual: "the year's actual",
  ytdPlusLastYear: "this year so far plus last year's rest of the year",
  annualized:
    "partly this year so far, annualized (no last-year history for some feeds — a December distribution would be missed)",
  none: "no investment transactions stored for this year",
} as const;

/** The Roth IRA section's tip on its wage AGI. */
export const WAGE_AGI_TIP =
  "Salary, bonus and other pay, minus the money that comes out before tax (pre-tax 401(k), payroll HSA, health insurance) and HSA money you pay in yourself. It's before any Traditional IRA deduction. Investment income isn't included here, so treat it as a floor for things like Roth IRA limits.";
