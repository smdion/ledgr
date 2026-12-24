// Pay labels: pay periods, bonus destinations, payday weeks and the Paycheck page's tips.

import type { PayPeriod, SalaryDivisor } from "../enum-values";
import { isPayPeriod } from "../pay-periods";

export const PAY_PERIOD_LABELS: Record<PayPeriod, string> = {
  weekly: "Weekly",
  biweekly: "Biweekly",
  semimonthly: "Semimonthly",
  monthly: "Monthly",
};
/** The Paycheck card header's caption for the year's bonus, under the annual salary. */
export const HEADER_BONUS_LABEL = "bonus";

/** The label for a stored pay period; an unknown one is shown as stored. */
export function payPeriodLabel(payPeriod: string): string {
  return isPayPeriod(payPeriod) ? PAY_PERIOD_LABELS[payPeriod] : payPeriod;
}

/** "Salary ÷" choices (Salary Profile entry `salaryDivisor`). */
export const SALARY_DIVISOR_OPTIONS = [
  {
    value: "pay_periods",
    label: "Pay periods",
    title:
      "Each check is the salary ÷ the pay schedule's usual periods (26 biweekly): a 27-payday year pays an extra check.",
  },
  {
    value: "paydays",
    label: "Year's paydays",
    title:
      "Each check is the salary ÷ the year's own paydays (27 in a 27-payday year): the year's pay stays the salary.",
  },
] as const satisfies readonly {
  value: SalaryDivisor;
  label: string;
  title: string;
}[];

/** "Bonus goes to" choices (Salary Profile entry `bonusDestination`). */
export const BONUS_DESTINATION_OPTIONS = [
  { value: "budget", label: "Budget" },
  { value: "spending", label: "Extra spending" },
] as const;

/** Which biweekly payday week a job is on. */
export const PAY_WEEK_LABELS: Record<string, string> = {
  even: "Even weeks",
  odd: "Odd weeks",
  na: "—",
};

/** A pay stub check's finding, by its status. */
export const PAYSTUB_STATUS_LABELS = {
  match: "Matches",
  off: "Off",
  skipped: "Not compared",
} as const;

/** Deduction names shown in capitals, by their lowercase name. */
export const DEDUCTION_ACRONYMS: Record<string, string> = {
  hsa: "HSA",
  ira: "IRA",
  fsa: "FSA",
};

/** The pay stub's tips. */
export const PAY_STUB_TIPS = {
  grossPay: "Your total pay before any deductions or taxes are taken out",
  federalTaxable:
    "Gross pay minus before-tax deductions — what federal income tax is figured on",
  federalWithholding:
    "Federal income tax withheld based on your W-4 filing status and salary. This is your per-job withholding election — retirement projections use a separate filing status setting.",
  socialSecurity:
    "6.2% of wages up to the annual wage base limit — stops once you hit the cap",
  medicare:
    "1.45% of all wages with no cap — an additional 0.9% applies above $200k/person. Note: MFJ filers' actual liability threshold is $250k combined, so you may receive a credit if household income is below that.",
  netPay: "Your actual take-home amount after all deductions and taxes",
};

/** The Bonus section's tips. */
export const BONUS_TIPS = {
  goesTo:
    "Extra spending: the bonus isn't part of your budget. Living Costs shows its take-home as its own bar instead of counting it as unallocated.",
  multiplier:
    "Scales your bonus target — 1.0x means on-target, higher means exceeding expectations",
  actual:
    "Lock in this year's actual bonus once it's paid out, instead of the calculated salary x percent x multiplier. Only affects this calendar year — next year's projections still use the full formula.",
  paidOn:
    "Date when bonus is typically paid. Helps model contribution timing and cash flow.",
  federalSupplemental:
    "Bonuses use the flat supplemental withholding rate instead of your regular bracket. Bonus pay over $1,000,000 is withheld at the mandatory top rate.",
};

/** The pay schedule section's tips. */
export const PAY_SCHEDULE_TIPS = {
  knownPayday:
    "Any real payday. It sets which months get a third biweekly paycheck. Blank uses the job's start date.",
  salaryDivisor:
    "What each check divides the salary by. Pay periods: the schedule's usual number, so a year with an extra payday pays an extra check. Year's paydays: this year's own count, so the year's pay stays the salary. It matters only in a year with more paydays than usual.",
  budgetPaychecks:
    "How many paychecks a month the budget counts on. Blank uses the usual number for the pay schedule.",
};

/** The Paycheck card's other tips. */
export const PAYCHECK_TIPS = {
  ficaShare: "Your share of FICA",
  extraWithholding:
    "W-4 Step 4(c) — a flat extra amount added to federal withholding each paycheck, on top of the bracket calculation.",
  otherPay:
    "Lines on your stub's earnings side besides salary. A taxable benefit that isn't paid (e.g. group life insurance over $50k) adds to your taxes but not your take-home.",
  stubCheck:
    "Ledgr compares each figure with its own for the same check, and says what most likely explains a difference — a deduction taxed differently, a taxable benefit, or the W-4.",
};
