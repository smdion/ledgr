/** What each figure of the chat's paycheck and budget tools means, in the
 *  Paycheck, Taxes and Budget pages' words. */
import type { Meaning } from "./figures";

const NOT_YEAR_TO_DATE = "the whole tax year, estimated, not year to date";

export const PAYCHECK_LEFT_OUT =
  "Tax credits and income other than wages: this year's tax counts wages only.";

export const PAYCHECK_MEANINGS = {
  taxYear: {
    label: "Tax year",
    means: "The tax year these figures are for.",
  },
  filingStatus: {
    label: "Filing status",
    means: "The tax filing status the household's tax is figured for.",
  },
  filingStatusNone: {
    label: "Filing status",
    means: "Not set: no filing status is saved and no W-4 stands in.",
  },
  incomeGross: {
    label: "Household gross pay",
    means: `Everyone's gross pay for ${NOT_YEAR_TO_DATE}.`,
    calculation: "PAY-25",
  },
  federalWages: {
    label: "Wage AGI",
    means:
      "Wages subject to federal income tax: gross pay less pre-tax payroll money.",
    glossary: "AGI",
    calculation: "TAX-02",
  },
  taxableIncome: {
    label: "Taxable income",
    means: "Wage AGI less deductions: the income the federal brackets tax.",
    calculation: "TAX-01",
  },
  federalIncomeTax: {
    label: "Federal income tax",
    means: `Federal income tax on the household's wages for ${NOT_YEAR_TO_DATE}. No credits.`,
    calculation: "TAX-01",
  },
  socialSecurityTax: {
    label: "Social Security tax",
    means: `Social Security tax on wages for ${NOT_YEAR_TO_DATE}.`,
    glossary: "FICA",
    calculation: "TAX-01",
  },
  medicareTax: {
    label: "Medicare tax",
    means: `Medicare tax on wages for ${NOT_YEAR_TO_DATE}, Additional Medicare included.`,
    glossary: "FICA",
    calculation: "TAX-01",
  },
  federalAndFicaTax: {
    label: "Federal and FICA tax",
    means:
      "Federal income tax plus Social Security and Medicare tax for the year. Not the household's total tax: state and local income tax are not in it.",
    calculation: "TAX-01",
  },
  federalEffectiveRate: {
    label: "Effective rate",
    means: "Federal income tax ÷ wage AGI. FICA is left out.",
    calculation: "TAX-11",
  },
  marginalRate: {
    label: "Marginal rate",
    means: "The federal bracket rate on the next dollar of wages.",
    calculation: "TAX-11",
  },
} satisfies Record<string, Meaning>;

/** One legend for every person row: their keys are unique across the row. */
export const PERSON_LEGEND = {
  salary: {
    label: "Salary",
    means:
      "Yearly salary under the active Salary Profile. 0 with no current job (see upcomingJob).",
  },
  gross: {
    label: "Gross pay per check",
    means: "One regular paycheck's gross pay.",
    calculation: "PAY-01",
  },
  amount: {
    label: "Deduction per check",
    means: "This deduction's amount on one regular paycheck.",
    calculation: "PAY-03",
  },
  federalWithholding: {
    label: "Federal withholding per check",
    means: "Federal income tax withheld from one regular paycheck.",
    calculation: "PAY-06",
  },
  socialSecurity: {
    label: "Social Security per check",
    means: "Social Security tax withheld from one regular paycheck.",
    calculation: "PAY-10",
  },
  medicare: {
    label: "Medicare per check",
    means: "Medicare tax withheld from one regular paycheck.",
    calculation: "PAY-11",
  },
  netPay: {
    label: "Take-home per check",
    means:
      "One regular paycheck after federal withholding, FICA and deductions. Before state and local tax, which Ledgr doesn't model.",
    calculation: "PAY-13",
  },
  salaryPay: {
    label: "Salary this year",
    means: `Salary paid for ${NOT_YEAR_TO_DATE}.`,
    calculation: "PAY-24",
  },
  bonusPay: {
    label: "Bonus this year",
    means: `Bonus paid for ${NOT_YEAR_TO_DATE}.`,
    calculation: "PAY-24",
  },
  grossPay: {
    label: "Gross pay this year",
    means: `Salary and bonus for ${NOT_YEAR_TO_DATE}.`,
    calculation: "PAY-25",
  },
  takeHomeRegular: {
    label: "Take-home from regular checks this year",
    means: `Regular checks' take-home for ${NOT_YEAR_TO_DATE}. Before state and local tax.`,
    calculation: "PAY-25",
  },
  takeHomeBonus: {
    label: "Take-home from the bonus this year",
    means: `The bonus check's take-home for ${NOT_YEAR_TO_DATE}. Before state and local tax.`,
    calculation: "PAY-25",
  },
} satisfies Record<string, Meaning>;

const PLANNED =
  "this tax year's planned money (the Contributions page's Projected view)";

/** What a person's contributions mean when the summary resolves none of their rows. */
export const NO_ACTIVE_JOB =
  "No active job under the active Salary Profile: the Contributions page counts none of this person's contributions, an IRA paid outside payroll included. That doesn't mean they save nothing.";

/** One legend for the contributions tables: each account group as its Contributions card shows it. */
export const CONTRIBUTION_LEGEND = {
  employee: {
    label: "Contributions",
    means: `The person's own contributions to this account for ${PLANNED}: the money paid through payroll and outside it together, bonus checks included. Employer match not included.`,
    calculation: "LIM-22",
  },
  throughPayroll: {
    label: "Paid through payroll",
    means: `The part of the contributions taken from paychecks, Roth included, for ${PLANNED}.`,
    calculation: "LIM-22",
  },
  outsidePayroll: {
    label: "Paid outside payroll",
    means: `The part the person pays in themselves, not through a paycheck (an IRA, a brokerage or an HSA funded by hand), for ${PLANNED}.`,
    calculation: "LIM-22",
  },
  fromBonus: {
    label: "From bonus checks",
    means: `The part of the contributions taken from this year's bonus check, for ${PLANNED}.`,
    calculation: "PAY-17",
  },
  employerMatch: {
    label: "Employer match",
    means: `The employer's money into this account for ${PLANNED}.`,
    calculation: "LIM-18",
  },
  totalWithoutMatch: {
    label: "All contributions",
    means: `Every account's contributions together for ${PLANNED}, without the employer match.`,
    glossary: "Savings rate",
    calculation: "LIM-26",
  },
  totalWithMatch: {
    label: "All contributions with match",
    means: `Every account's contributions and employer match together for ${PLANNED}.`,
    glossary: "Savings rate",
    calculation: "LIM-26",
  },
} satisfies Record<string, Meaning>;

const AT_YEAR_END =
  "at the year's end, in that year's dollars; the current year as of its latest snapshot";

/** One legend for every year row of the net worth tool. */
export const YEAR_LEGEND = {
  year: {
    label: "Year",
    means:
      "The calendar year. A past year is as finalized at its end; the current year is as of snapshotDate.",
  },
  isCurrentYear: {
    label: "Current year",
    means: "Yes for this year, which isn't finalized yet.",
  },
  netWorth: {
    label: "Net worth",
    means: `Everything owned less everything owed, ${AT_YEAR_END}. The home counts at its market value.`,
    calculation: "HH-22",
  },
  netWorthChange: {
    label: "Change",
    means:
      "Net worth's change in dollars since the year before it, as the Trends page's Year-over-Year History shows it. Null for the first year.",
    calculation: "HH-21",
  },
  netWorthChangePercent: {
    label: "Change %",
    means:
      "That change as a fraction of the year before's net worth. Null for the first year, or when that net worth was 0.",
    calculation: "HH-21",
  },
  netWorthChangeToLatest: {
    label: "Change to the latest year",
    means:
      "Net worth's change in dollars from this year to the latest year in the table, as the Historical page's Total Growth gives it from the first year. 0 for the latest year.",
    calculation: "HH-21",
  },
  totalAssets: {
    label: "Assets",
    means: `All accounts, cash, the home and other assets, ${AT_YEAR_END}.`,
    calculation: "HH-22",
  },
  totalLiabilities: {
    label: "Liabilities",
    means: `The mortgage and other debts, ${AT_YEAR_END}.`,
    calculation: "HH-22",
  },
  allAccounts: {
    label: "All accounts",
    means: `Every investment account, Retirement and Portfolio alike, ${AT_YEAR_END}. Not Portfolio money alone, and not the Projection's retirement money.`,
    glossary: "Retirement vs Portfolio money",
    calculation: "HH-21",
  },
  cash: { label: "Cash", means: `Cash, ${AT_YEAR_END}.`, calculation: "HH-21" },
  homeValue: {
    label: "Home value",
    means: `The home's estimated value, or its purchase price when no estimate is entered, ${AT_YEAR_END}. 0: no home.`,
    calculation: "HH-23",
  },
  mortgageBalance: {
    label: "Mortgage",
    means: `The mortgage owed, ${AT_YEAR_END}.`,
    calculation: "HH-21",
  },
  otherAssets: {
    label: "Other assets",
    means: `Other assets entered, ${AT_YEAR_END}.`,
    calculation: "HH-21",
  },
  otherLiabilities: {
    label: "Other debts",
    means: `Debts other than the mortgage, ${AT_YEAR_END}.`,
    calculation: "HH-21",
  },
  grossIncome: {
    label: "Gross income",
    means:
      "The year's gross income. A past year: as entered on the Historical page, where 0 can mean none was entered. The current year: the active Salary Profile's expected pay for the year.",
    calculation: "HH-21",
  },
  taxesPaid: {
    label: "Taxes paid",
    means:
      "Taxes paid for the year, as entered on the Historical page. Null: not recorded; the current year never is until it is finalized.",
    calculation: "HH-21",
  },
} satisfies Record<string, Meaning>;

export const BUDGET_NOT_SET_UP =
  "Not set up: there is no active Budget profile, so the Budget page shows no budget.";

export const BUDGET_MEANINGS = {
  activeColumn: {
    label: "Budget",
    means:
      "The household's budget: the active column (spending level) of the active Budget profile, as the Budget page shows it.",
    glossary: "Budget",
    calculation: "HH-27",
  },
  annualTotal: {
    label: "Budget for the year",
    means: "The active column's monthly total × 12.",
    calculation: "HH-27",
  },
  annualTotalByMonths: {
    label: "Budget for the year",
    means:
      "Each column's monthly total × the months it covers, summed: this profile spends at different levels through the year.",
    calculation: "HH-27",
  },
  netMonthlyIncome: {
    label: "Monthly take-home for the budget",
    means:
      "Take-home from regular checks only, no bonus, counted as each job's budget checks a month (2 for biweekly, not 26 ÷ 12). 12 × this understates the year's take-home. Null: no one has a paycheck.",
    calculation: "PAY-30",
  },
} satisfies Record<string, Meaning>;

export const COLUMN_LEGEND = {
  active: {
    label: "Active column",
    means:
      "Yes for the household's budget; the other columns are other spending levels on this profile.",
    glossary: "Budget",
  },
  months: {
    label: "Months",
    means:
      "The months of the year this column covers. Null: the profile doesn't weight its columns by months.",
  },
  totalMonthly: {
    label: "Monthly total",
    means: "This column's budget for a month, as entered (today's dollars).",
    calculation: "HH-27",
  },
  essentialTotal: {
    label: "Essential",
    means: "This column's essential items for a month.",
    calculation: "HH-27",
  },
  discretionaryTotal: {
    label: "Discretionary",
    means: "This column's discretionary items for a month.",
    calculation: "HH-27",
  },
  total: {
    label: "Category total",
    means: "This category's budget for a month in this column.",
  },
  amount: {
    label: "Item amount",
    means: "This item's budget for a month in this column.",
  },
  essential: {
    label: "Essential item",
    means: "Yes when the item is marked essential.",
  },
} satisfies Record<string, Meaning>;
