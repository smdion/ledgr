/** What each figure of the chat's paycheck tool means, in the Paycheck and
 *  Taxes pages' words. */
import type { Meaning } from "@/server/tools/figures";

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
