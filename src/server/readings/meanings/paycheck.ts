/** What each figure of the chat's paycheck tool means, in the Paycheck and
 *  Taxes pages' words. */
import type { Meaning } from "@/server/tools/figures";

const NOT_YEAR_TO_DATE = "the whole tax year, estimated, not year to date";

export const PAYCHECK_LEFT_OUT =
  "Tax credits other than the child tax credit, and income other than wages: this year's tax counts wages only.";

export const PAYCHECK_MEANINGS = {
  taxYear: {
    label: "Tax year",
    means: "The tax year these figures are for.",
    calculation: "TAX-01",
  },
  filingStatus: {
    label: "Filing status",
    means: "The tax filing status the household's tax is figured for.",
    calculation: "PAY-28",
  },
  noFilingStatus: {
    label: "Filing status",
    means: "Not set: no filing status is saved and no W-4 stands in.",
    calculation: "PAY-28",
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
    means: `Federal income tax on the household's wages for ${NOT_YEAR_TO_DATE}. It is after the child tax credit when the children's birth years are entered on Taxes. No other credit.`,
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

/** What each person's figures mean; each belongs to the person it names. */
export const PERSON_MEANINGS = {
  salary: {
    label: "Salary",
    means:
      "Yearly salary under the active Salary Profile. Zero with no current job (see the upcoming job's start). Absent: the current job has no salary recorded, and a note says why.",
    calculation: "PAY-27",
  },
  payFrequency: {
    label: "Pay frequency",
    means: "How often the current job pays a regular check.",
    calculation: "PAY-23",
  },
  checksPerYear: {
    label: "Checks a year",
    means:
      "How many regular checks the current job pays this tax year, as the Paycheck page writes it beside the pay frequency.",
    calculation: "PAY-23",
  },
  budgetChecksPerMonth: {
    label: "Budget checks a month",
    means:
      "How many of this job's regular checks the Budget counts in a month: the Paycheck page's budget setting, else the pay frequency's usual count. The Budget's monthly take-home counts this many checks.",
    calculation: "PAY-30",
  },
  nextPayDate: {
    label: "Next pay date",
    means: "The current job's next regular payday.",
    calculation: "PAY-23",
  },
  gross: {
    label: "Gross pay per check",
    means: "One regular paycheck's gross pay.",
    calculation: "PAY-01",
  },
  preTaxDeduction: {
    label: "Pre-tax deduction per check",
    means:
      "This deduction's amount on one regular paycheck, taken before federal income tax.",
    calculation: "PAY-03",
  },
  postTaxDeduction: {
    label: "Post-tax deduction per check",
    means:
      "This deduction's amount on one regular paycheck, taken after tax (Roth money included).",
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
  jobStart: {
    label: "Current job's start",
    means:
      "The day the current job started this year: pay before it isn't in this year's figures.",
    calculation: "PAY-24",
  },
  bonusCounted: {
    label: "Bonus counted",
    means:
      "No: this employer's bonus has no date, so this year's figures leave it out.",
    calculation: "PAY-24",
  },
  upcomingJobStart: {
    label: "Upcoming job's start",
    means:
      "The day a job at this employer starts. There is no paycheck until then, so salary is zero.",
    calculation: "PAY-27",
  },
} satisfies Record<string, Meaning>;
