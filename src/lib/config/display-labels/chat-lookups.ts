// What each chat lookup sends to Anthropic, as Help's "Is the chat secure?" lists it. Each line
// states what the lookup's reading (server/readings/entries/) sends: change it with the reading.

/** One line per kind of data, with the lookups that send it: the `page` tool's topics and the
 *  other tools. A test holds them to the chat's own both ways, so none can be missing here. */
export const CHAT_LOOKUPS_SEND = [
  {
    lookup: "Retirement verdict and Coast FIRE",
    tools: ["retirement_verdict", "coast_fire"],
    sends:
      "whether the plan holds, the year it fails and why, and success rates. Also the year contributions could stop, with the withdrawal, spending, end balance and shortfall behind it.",
  },
  {
    lookup: "Retirement balances and withdrawals",
    tools: ["nest_egg", "retirement_withdrawal"],
    sends:
      "the nest egg, the end balance and the first year's withdrawal, with the Simulation's median for each and its range for the balances. Also the peak balance and its year.",
  },
  {
    lookup: "A year of the plan",
    tools: ["year_detail"],
    sends:
      "that year's balance, the Simulation's range and example runs, and the return, inflation and raise rates. Also the year's pay, saving, withdrawals, Social Security, required withdrawals, giving to charity and spending not covered.",
  },
  {
    lookup: "Plan settings",
    tools: ["plan_settings"],
    sends:
      "retirement years, salary raises, inflation, the spending raise, growth rates, the withdrawal strategy, filing status, the first year's Retirement budget and the years retirement money and each account type run out. Also the Simulation's glide path, asset classes by name and share, return, spread, inflation and spending cuts, and what the budget buys in the plan's last year.",
  },
  {
    lookup: "Net worth",
    tools: ["net_worth_history"],
    sends:
      "every year's net worth, its change and taxes paid, and the day of the latest snapshot. For the year asked about: total assets and liabilities, all accounts together, cash, home, mortgage, other assets and debts, and gross income.",
  },
  {
    lookup: "Two years compared",
    tools: ["compare_years"],
    sends:
      "each of the two years' net worth, what moved it (saving, investment gains, debt, home value and the rest), the mortgage balance and scheduled interest, and the changes between the years. For all investment accounts together: start, money in, growth, money out, transfers, fees, end and return, and what the household and its employers added. The name of anyone whose room under an IRS limit isn't known, or who added more than the limit. The estimated take-home pay, and the name of anyone whose pay it leaves out. For taxes: gross income, AGI, taxes paid, effective tax rate, and the balances by tax type. Each year's savings rate, FI target and FI progress. A note the page shows can name a loan or a job it leaves out, an account, a milestone reached (your own goals' names included), or the plan's verdict when a year was closed.",
  },
  {
    lookup: "Two years' spending compared",
    tools: ["compare_spending_years"],
    sends:
      "each budget category's name, what it spent in each of the two years and the change, what the budget app budgeted for it and the difference, and the totals. Also the budget app's name, the months compared, the day of the last sync and, when a year is partly covered, the day the app's transactions start.",
  },
  {
    lookup: "Pay and tax",
    tools: ["paycheck"],
    sends:
      "each person's name, salary, pay schedule, next payday, job start dates and employer names. A check's pay, taxes, take-home and each deduction by name. The year's pay and bonus, and the household's filing status, wages, taxable income, taxes and tax rates.",
  },
  {
    lookup: "Contributions",
    tools: ["paycheck"],
    sends:
      "for each person and the joint accounts, each account's name and the money going in: through payroll, outside it, from a bonus and from the employer. Also the money in so far this year, each yearly IRS limit and the room left under it.",
  },
  {
    lookup: "Savings rate",
    tools: ["savings_rate"],
    sends:
      "the household's gross pay, the amount saved and the rate, with and without the employer match, and the shares going to Retirement and Portfolio accounts. Also the savings rate settings and the Financial Checkup's light.",
  },
  {
    lookup: "Emergency fund",
    tools: ["emergency_fund"],
    sends:
      "the fund's balance, money lent from it, months covered, its target and essential spending. Every savings goal's name, balance, target and monthly amount. Cash, the budget app it comes from, and Retirement and Portfolio money by tax type, with how much is locked and the days these were read.",
  },
  {
    lookup: "Budget",
    tools: ["budget"],
    sends:
      "the Budget profile's name, every column's name, total and months of the year, the year's total and monthly take-home pay. For the active column, every category and item by name, with its amount and whether it is essential.",
  },
  {
    lookup: "Transactions",
    tools: ["query"],
    sends:
      "totals, or single transactions, up to 200 rows a search. A transaction's row can hold its date, payee, category, account and amount.",
  },
  {
    lookup: "Anything else Ledgr stores about your money",
    tools: ["query"],
    sends:
      "up to 200 rows a search of the budget, savings funds, brokerage goals, contributions, debts, mortgage, property tax, utilities, work on the home, other assets, year-end figures, Performance, account balances and the plan's settings and years. Also people's names and birth years, jobs, employers, past pay and profile names.",
  },
  {
    lookup: "Holdings and linked investment accounts",
    tools: ["query"],
    sends:
      "for a person with the Portfolio permission only: the funds and stocks held, their shares and values, the buys, sells and dividends as the bank describes them, and bank-linked accounts with their balances.",
  },
  {
    lookup: "Spending by category",
    tools: ["spending_by_category"],
    sends:
      "each budget category's name and what it spent this month, quarter or year to date and in the same months a year before, with the change, and the totals. Also the budget app's name and the days compared.",
  },
  {
    lookup: "Asset mix",
    tools: ["asset_mix"],
    sends:
      "the dollars and share in each fund category and asset class, its target and gap, and what to sell and buy, with how much of it is in tax-advantaged accounts. Also the names of the asset classes, glide path and Retirement Profile, and the days the holdings were valued. It names no fund or account.",
  },
  {
    lookup: "Plan what-ifs",
    tools: ["try_plan"],
    sends:
      "for the saved plan and the changed one, whether the plan holds, the year it fails, the retirement year, the nest egg, the last year and the end balance. Also the saved plan's success rate and what the what-if assumes.",
  },
  {
    lookup: "Investment returns",
    tools: ["investment_performance"],
    sends:
      "each recorded year's return, gain or loss, contributions, employer match, distributions, rollovers, fees and start and end balance, for all accounts or one category. Also the lifetime gains, contributions, match and fees, the investments' value and the day of the latest snapshot. When the Performance account totals and the snapshot's differ, both totals. A note the page shows about a record it can't read can name its account.",
  },
  {
    lookup: "Account balances",
    tools: ["portfolio_balances"],
    sends:
      "the latest portfolio snapshot's day and total, and its balances by account type, institution, person, person and tax type, and tax bucket. Also each active account's balance by its name, and a note the page shows about an owner no longer in People.",
  },
  {
    lookup: "Tax buckets now",
    tools: ["tax_buckets"],
    sends:
      "the latest snapshot's total, accessible and locked Retirement money, for the household and for each tax bucket, with any part no single person owns. Also the Tax Buckets page's notes, which can name an account.",
  },
  {
    lookup: "Tax buckets at retirement",
    tools: ["tax_buckets_at_retirement"],
    sends:
      "the retirement transition year with each person's name and age in it, and the total, accessible and locked amounts there, for the household and for each tax bucket, with any part no single person owns. Each is in today's dollars, and also in that year's own when that year is a later one. Also the Tax Buckets page's notes, which can name an account.",
  },
  {
    lookup: "Stress test",
    tools: ["stress_test"],
    sends:
      "for the plan as it runs and for its Weak markets and Strong markets rows: each row's lowest and highest growth rate, its first-year rate, and its nest egg at retirement in today's dollars. Also the notes on the plan's setup, which can name an account type.",
  },
  {
    lookup: "Projection Health notes",
    tools: ["projection_health"],
    sends:
      "each note the Projection Health card shows, under its heading: the contribution order, the glide path, the growth, inflation and salary growth assumptions, and a common starting point for the withdrawal strategy. A salary growth note names its person.",
  },
  {
    lookup: "Strategy comparison",
    tools: ["strategy_comparison"],
    sends:
      "each withdrawal strategy's row of the comparison the Retirement page last ran: whether and when it falls short, its Success and Stability, its spending, withdrawals and legacy in today's dollars, and the table's setup notes. It never runs the comparison.",
  },
  {
    lookup: "How Ledgr works",
    tools: ["explain_ledgr"],
    sends: "Ledgr's own documentation only.",
  },
] as const;
