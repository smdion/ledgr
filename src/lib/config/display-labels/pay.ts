// Pay labels: pay periods, bonus destinations, payday weeks, and the refusals
// of a save that needs pay Ledgr can't work out.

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

/** Why a job's net pay for extra-paycheck routing is refused: the job has no
 *  active Salary Profile entry, or no tax brackets for its W-4 filing status. */
export const NET_PAY_REFUSALS = {
  noSalaryEntry:
    "This job has no entry in the active Salary Profile. Add one before saving extra-paycheck routing.",
  noBrackets: (employer: string) =>
    `No tax brackets are stored for the W-4 filing status the active Salary Profile sets for the job at ${employer}.`,
};

/** A job held now with no entry in the Salary Profile a page reads (null: there is no profile). */
export const noPayRecordedNote = (employer: string, profile: string | null) =>
  `The job at ${employer} has no salary in ${profile === null ? "a Salary Profile" : `the Salary Profile "${profile}"`}, so its pay counts as $0 here. Add its salary in Profiles → Salary.`;

/** A bonus typed for a past year on the Historical page while the person has no salary for it. */
export const bonusNeedsYearSalaryRefusal = (person: string, year: number) =>
  `${person} has no salary recorded for ${year}. Enter the salary first ($0 if there was none), then the bonus.`;

/** A bonus typed for this year on the Historical page while the job's salary isn't known. */
export const bonusNeedsSalaryRefusal = (employer: string) =>
  `The job at ${employer} has no salary recorded for this year. Enter the salary first, then the bonus.`;

/** Finalizing a year whose gross income would leave out a job with no pay recorded. */
export const grossIncomeMissingPayRefusal = (
  employers: readonly string[],
  year: number,
) =>
  `${year}'s gross income would leave out pay that isn't recorded: ${employers.join(", ")}. Add the salary in Profiles → Salary, or record it for ${year} on the Historical page, then finalize.`;

/** The Historical page's card for the pay of past years that have no year-end row yet. */
export const OPEN_YEAR_PAY = {
  title: "Pay for years not finalized yet",
  help: "Finalizing a year records everyone's pay for it. Double-click a cell to enter it: the salary first, then any bonus. Without one, the bonus counts as $0. Enter a $0 salary for someone who had no pay.",
  columns: ["salary", "bonus"],
} as const;

/** Finalizing a past year while someone who held a job in it has no salary recorded for it. */
export const pastYearMissingPayRefusal = (
  people: readonly string[],
  year: number,
) =>
  `${year}'s gross income would leave out pay that isn't recorded: ${people.join(", ")}. Record the salary for ${year} on the Historical page ($0 if there was none), then finalize.`;

/** Savings allocations refused while the income pool (pay less the budget)
 *  can't be worked out: no budget, or no current job's paycheck. */
export const NO_INCOME_POOL_REFUSAL =
  "The income pool can't be worked out: it needs a budget and a current job's paycheck. Set up whichever is missing first.";
