// What the server says when pay it needs isn't known: the note beside a total that leaves a job out,
// and the refusals of a save. Apart from display-labels, which every page loads.
import { SALARY_PROFILE_PLACE } from "./profile-tabs";

/** Why a job's net pay for extra-paycheck routing is refused: the job has no
 *  active Salary Profile entry, or no tax brackets for its W-4 filing status. */
export const NET_PAY_REFUSALS = {
  noSalaryEntry:
    "This job has no entry in the active Salary Profile. Add one before saving extra-paycheck routing.",
  noBrackets: (employer: string) =>
    `No tax brackets are stored for the W-4 filing status the active Salary Profile sets for the job at ${employer}.`,
};

/** A job held now with no entry in the Salary Profile a page reads. */
export const noPayRecordedNote = (employer: string, profile: string) =>
  `The job at ${employer} has no salary in the Salary Profile "${profile}", so its pay counts as $0 here. Add its salary in ${SALARY_PROFILE_PLACE}.`;

/** A page that counts pay while someone holds a job and no Salary Profile is active. */
export const NO_SALARY_PROFILE_NOTE = `No Salary Profile is active, so pay counts as $0 here. Make one active on ${SALARY_PROFILE_PLACE}.`;

/** Where extra paychecks go, for a job the active Salary Profile has no entry for, or with none
 *  active: how often it pays isn't known. */
export const NO_PAY_FOR_EXTRA_CHECKS = `No active Salary Profile has this job's pay, so Ledgr can't tell which months have an extra paycheck. Set it on ${SALARY_PROFILE_PLACE}.`;

/** A bonus typed for a past year on the Historical page while the person has no salary for it. */
export const bonusNeedsYearSalaryRefusal = (person: string, year: number) =>
  `${person} has no salary recorded for ${year}. Enter the salary first ($0 if there was none), then the bonus.`;

/** A bonus typed for this year on the Historical page while the job's salary isn't known. */
export const bonusNeedsSalaryRefusal = (employer: string) =>
  `The job at ${employer} has no salary recorded for this year. Enter the salary first, then the bonus.`;

/** Savings allocations refused while the income pool (pay less the budget)
 *  can't be worked out: no budget, or no current job's paycheck. */
export const NO_INCOME_POOL_REFUSAL =
  "The income pool can't be worked out: it needs a budget and a current job's paycheck. Set up whichever is missing first.";
