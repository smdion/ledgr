/** What each page shows and its main cards, in the sidebar's order, Help last. The
 *  chat names pages and cards from this list, and Help lists it
 *  (tests/components/chat-pages.test.ts holds it to the sidebar and the cards). */
export const PAGE_CONTENTS = [
  {
    page: "Dashboard",
    shows:
      "Two views, picked beside the title. Basic, the one it opens on: what to do now, net worth, and answers on take-home pay, the budget, the emergency fund, saving, savings goals, retirement and financial independence. Advanced: a card each for net worth, balances, income, savings goals, spending, contributions and retirement.",
    cards: [
      "What to Do Now",
      "Where You Stand",
      "Net Worth",
      "Current Balances",
      "Household Income",
      "Financial Checkup",
      "Savings Goals",
      "Budget & Spending",
      "Retirement",
    ],
  },
  {
    page: "Paycheck",
    shows:
      "Each person's paycheck from gross pay to take-home, with withholding and bonus.",
    cards: [
      "Pay stub (one check)",
      "Withholding (W-4)",
      "Bonus",
      "Household Contribution Snapshot",
    ],
  },
  {
    page: "Contributions",
    shows:
      "What the household puts into each account, the employer match and savings rates.",
    cards: ["Total Savings", "Employer Match", "Profile Comparison"],
  },
  {
    page: "Budget",
    shows:
      "Today's monthly budget by category and line item, for the active Budget Profile and its column.",
    cards: ["Budget"],
  },
  {
    page: "Savings",
    shows:
      "The emergency fund in months of spending, savings goals, their monthly amounts and transactions.",
    cards: [
      "Total Saved",
      "Emergency Fund",
      "Emergency Fund Detail",
      "Goals",
      "Allocations",
      "Transactions",
    ],
  },
  {
    page: "Expenses",
    shows:
      "Actual spending against the budget by category, a year-over-year comparison, and spending at one merchant.",
    cards: [
      "Expense Summary",
      "Budget vs Actual Charts",
      "Category Detail",
      "Year-over-Year Comparison",
      "Spending at a Merchant",
    ],
  },
  {
    page: "Portfolio",
    shows:
      "Every account's balance at each snapshot, by account type and by tax bucket.",
    cards: [
      "Portfolio Snapshots",
      "Account Balances",
      "By Account Type",
      "Tax Bucket",
    ],
  },
  {
    page: "Performance",
    shows:
      "Each year's returns, contributions and gains by account and category.",
    cards: ["Annual Performance", "Lifetime Contributions"],
  },
  {
    page: "Brokerage",
    shows:
      "The Portfolio accounts' projection, with long-term goals, planned events and cost basis.",
    cards: [
      "Brokerage Projection",
      "Goal Funding Status",
      "Long-Term Goals",
      "Planned Events",
      "Cost Basis",
    ],
  },
  {
    page: "House",
    shows:
      "The home's value, mortgage balance, equity, property taxes and improvements.",
    cards: [
      "Mortgage Balance",
      "Equity",
      "Property Taxes",
      "Home Improvements",
    ],
  },
  {
    page: "Assets",
    shows: "Other assets the household owns and their values.",
    cards: [],
  },
  {
    page: "Liabilities",
    shows: "The mortgage, its payoff and refinance options, and other debts.",
    cards: ["Mortgage Balance", "Refinance Calculator", "Other Liabilities"],
  },
  {
    page: "Trends",
    shows:
      "Net worth over the years: its parts, key metrics, each year's change and progress to financial independence.",
    cards: [
      "Net Worth Charts",
      "Net Worth Composition",
      "Key Metrics",
      "Year-over-Year History",
      "Financial Independence",
    ],
  },
  {
    page: "Historical",
    shows:
      "Each finalized year's figures, two years compared, and each person's jobs and salaries.",
    cards: ["Year-End History", "Compare Years", "Job History"],
  },
  {
    page: "Utilities",
    shows: "Gas, water and electric bills and usage over time.",
    cards: [],
  },
  {
    page: "Profiles",
    shows:
      "The Budget, Salary, Contribution, Savings and Retirement Profiles, which are active, and saved Plans.",
    cards: [
      "Budget Profiles",
      "Salary Profiles",
      "Contribution Profiles",
      "Savings Profiles",
      "Projection Assumptions",
      "Growth choice",
      "Plans",
    ],
  },
  {
    page: "Retirement",
    shows:
      "The Projection at fixed returns, the Simulation's success rate, Coast FIRE and withdrawal strategies.",
    cards: [
      "Profile",
      "Retirement Projection",
      "Investment Survival",
      "Coast FIRE",
      "Nest Egg at Retirement",
      "Peak Balance",
      "End Balance",
      "Lifetime Stability",
      "Simulation Assumptions",
      "Withdrawal Strategy Comparison",
      "Projection Health",
    ],
  },
  {
    page: "Taxes this year",
    shows:
      "This year's federal tax on pay and bonus, the filing status, and whether a Roth IRA can be funded directly.",
    cards: ["Expected tax", "Filing Status", "Roth IRA"],
  },
  {
    page: "Tax buckets & basis",
    shows:
      "Each tax bucket's balance now and at retirement, with Roth basis and locked amounts.",
    cards: ["Total across these buckets", "Locked"],
  },
  {
    page: "Roth & conversions",
    shows:
      "When Roth conversions pay off, and which withdrawal order leaves the most after-tax value in today's dollars.",
    cards: [
      "Profile",
      "Roth conversion explorer",
      "Withdrawal-strategy comparison",
      "Medicare surcharge (IRMAA) exposure",
    ],
  },
  {
    page: "Relocation",
    shows:
      "The earliest safe year to move, and what the move does to the FI target, the FI year and whether the money lasts.",
    cards: [],
  },
  {
    page: "What-If",
    shows:
      "Temporary changes to contributions, deductions and savings, and their effect, before any is kept.",
    cards: ["Contribution accounts", "Deductions"],
  },
  {
    page: "Recommendations",
    shows: "Next steps in order, drawn from milestones and the other pages.",
    cards: ["What to Do"],
  },
  {
    page: "Milestones",
    shows:
      "The milestones the household has reached, the Financial Order of Operations, its level of wealth, the milestones on pace, and the ones still open.",
    cards: [
      "What You've Reached",
      "Financial Order of Operations",
      "Levels of Wealth",
      "On Pace",
      "Checklist and Rules",
    ],
  },
  {
    page: "Benchmarks",
    shows:
      "Returns against the market, what the household holds, its mix against its target, and fund costs.",
    cards: [
      "How You Did vs the Market",
      "How You're Doing",
      "What You Hold Now",
      "Your Mix vs Your Target",
      "What it costs",
    ],
  },
  {
    page: "Versions",
    shows:
      "Saved copies of the whole database: schedule, retention, backup and restore.",
    cards: ["Auto Schedule", "Retention", "Backup / Restore", "All Versions"],
  },
  {
    page: "Settings",
    shows:
      "The household, people, which Retirement page runs start on their own, reference data such as tax brackets and the three glide paths, and integrations.",
    cards: [
      "General",
      "Reference Data",
      "Integrations",
      "Glide paths",
      "Tax Brackets",
      "Contribution & Tax Limits",
    ],
  },
  {
    page: "Raw Data",
    shows: "An admin's read-only view of Ledgr's own database tables.",
    cards: [],
    inChat: false,
  },
  {
    page: "Help",
    shows:
      "How to use Ledgr, what each page shows, how Ledgr checks its figures, and how the chat keeps data private.",
    cards: [],
  },
] as const satisfies readonly {
  page: string;
  shows: string;
  cards: readonly string[];
  /** False keeps the page out of the chat's page list; Help still shows it. */
  inChat?: boolean;
}[];

/** The pages the chat names: every page but those flagged `inChat: false`. */
const FLAGGED: readonly { page: LedgrPage; inChat?: boolean }[] = PAGE_CONTENTS;
export const CHAT_PAGES: readonly LedgrPage[] = FLAGGED.filter(
  (p) => p.inChat !== false,
).map(({ page }) => page);

/** A page's name as the sidebar and Help show it. */
export type LedgrPage = (typeof PAGE_CONTENTS)[number]["page"];

/** The printed report's name where a page's would go: not a sidebar page. */
export const REPORT_PAGE = "printed report";

/** A page's cards as the sentence after what it shows; empty with none. */
export function cardsSentence(cards: readonly string[]): string {
  return cards.length > 0 ? ` Cards: ${cards.join(", ")}.` : "";
}
