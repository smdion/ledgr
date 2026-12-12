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
