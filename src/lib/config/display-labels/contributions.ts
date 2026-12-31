// Contribution labels: view periods, methods, employer match, HSA coverage,
// unnamed brokerage contributions, the Roth IRA step and joint-account refusals.

import type { EmployerMoneyKind } from "../account-types.types";
import { HSA_FAMILY_COVERAGE, type RothIraStep } from "../enum-values";
import { NO_PAY_SCHEDULE } from "../contribution-resolution-labels";
import { CONTRIBUTION_SETTINGS_PLACE } from "../contribution-settings-place";
import { CONTRIBUTION_PROFILE_PLACE } from "../profile-tabs";

/** A contribution view's period: its option label and an amount's suffix. */
export const CONTRIBUTION_PERIOD_TEXT = {
  paycheck: { label: "Per paycheck", suffix: "/paycheck" },
  monthly: { label: "Monthly", suffix: "/mo" },
  annual: { label: "Annual", suffix: "/yr" },
} as const;

/** What follows a year's amount in a view: Year to date is money in, not a yearly rate. */
export const YEAR_AMOUNT_SUFFIX = {
  projected: CONTRIBUTION_PERIOD_TEXT.annual.suffix,
  blended: CONTRIBUTION_PERIOD_TEXT.annual.suffix,
  ytd: " so far this year",
} as const;

export const CONTRIBUTION_METHOD_LABELS: Record<string, string> = {
  percent_of_salary: "% of Salary",
  fixed_per_period: "Fixed/Period",
  fixed_monthly: "Fixed/Month",
  fixed_annual: "Fixed/Year",
};

/** Shorter method labels used in the paycheck view. */
export const CONTRIBUTION_METHOD_LABELS_SHORT: Record<string, string> = {
  percent_of_salary: "% of salary",
  fixed_per_period: "$/period",
  fixed_monthly: "$/month",
  fixed_annual: "$/year",
};

export const EMPLOYER_MATCH_LABELS: Record<string, string> = {
  none: "No match",
  percent_of_contribution: "% of contribution",
  dollar_match: "$ match",
  fixed_annual: "Fixed annual",
};

/** A contribution card's no-match option: "not recognised" when the stored match
 *  type is outside the set (read as no match). */
export function noEmployerMatchLabel(
  row: { matchTypeUnrecognised?: true },
  matchedElsewhere: boolean,
): string {
  if (row.matchTypeUnrecognised) return "Match type not recognised";
  return matchedElsewhere ? "No match config of its own" : "No employer match";
}

/** How forms name an account's employer money, by what it is (`employerContribKind`): the word
 *  after its amount, its fields, and the percent field's example. */
export const EMPLOYER_MONEY_TEXT: Record<
  EmployerMoneyKind,
  { word: string; percent: string; amount: string; example: string }
> = {
  match: {
    word: "match",
    percent: "Match %",
    amount: "Match Amount",
    example: "e.g. 50",
  },
  discount: {
    word: "discount",
    percent: "Discount %",
    amount: "Discount Amount",
    example: "e.g. 10",
  },
};

/** Unit glyph for a match type's value field; null for "none". Display-only: never use it
 *  for %-to-decimal math. The cap check stays an inline `"percent_of_contribution"` test
 *  so a new type with a cap can't inherit its ×100/÷100 conversion. */
export const EMPLOYER_MATCH_VALUE_UNIT: Record<string, "%" | "$" | null> = {
  none: null,
  percent_of_contribution: "%",
  dollar_match: "$",
  fixed_annual: "$",
};

export const MATCH_TAX_LABELS: Record<string, string> = {
  pre_tax: "Traditional",
  tax_free: "Roth",
};

export const HSA_COVERAGE_LABELS: Record<string, string> = {
  self_only: "Self Only",
  family: "Family",
};

/** A tax type's label with the row's stored HSA coverage ("HSA · Family"), plus "(Family limit)"
 *  when its IRS limit is sized at Family though the row isn't (`limitCoverage`). */
export function withHsaCoverage(
  label: string,
  coverage: string | null,
  limitCoverage: string | null,
): string {
  const named = coverage ? HSA_COVERAGE_LABELS[coverage] : undefined;
  const own = named ? `${label} · ${named}` : label;
  return limitCoverage === HSA_FAMILY_COVERAGE &&
    coverage !== HSA_FAMILY_COVERAGE
    ? `${own} (${HSA_COVERAGE_LABELS[HSA_FAMILY_COVERAGE]} limit)`
    : own;
}

/** A brokerage contribution with no name of its own, by its stored parent. */
export const UNNAMED_BROKERAGE_LABEL = {
  retirement: "Retirement Brokerage",
  portfolio: "Long Term Brokerage",
} as const;

/** An ended job's money in an account the person pays into no more: its line on their cards. */
export function endedJobLineLabel(card: string): string {
  return `${card} (ended job)`;
}

/** The money a contribution put in before it was switched off: its line on that person's cards. */
export function switchedOffLineLabel(card: string): string {
  return `${card} (switched off)`;
}

/** Beside money so far that counts the plan since the last day its account is known through. */
export const ESTIMATED_MARK = "estimated";
/** Beside a total that leaves out a part Ledgr has no figure for: a contribution's money so far, or
 *  a hidden savings fund's past month. */
export const PART_NOT_RECORDED_MARK = "part not recorded";

/** The Roth IRA advice's step in a few words: the dashboard line. */
export const ROTH_IRA_STEP_SHORT_LABELS: Record<RothIraStep, string> = {
  switchToDirect: "Switch to direct",
  switchToBackdoor: "Switch to backdoor",
  useBackdoor: "Use backdoor",
  keepDirect: "Keep direct",
  waitForFinalIncome: "Wait for final income",
};

/** When a year's money outside payroll (an IRA, an HSA funded directly) is
 *  allowed: up to the next spring's filing deadline (IRC 6072(a)). */
export const UNTIL_FILING_DEADLINE = "until the tax-filing deadline";

/** Why an account save's owner is refused: a joint account has no person, and an IRS limit is
 *  per person, so a type with one needs an owner. */
export const OWNERSHIP_REFUSED = {
  personId:
    "personId must be set for individual accounts and null for joint accounts",
  limitedType:
    "IRS contribution limits are per person — choose who owns this account.",
} as const;

/** Why a joint account with no job refuses a percent: it has no pay of its own. */
export const JOINT_PERCENT_REFUSED = {
  salary:
    "Joint accounts using percent-of-salary contributions must be linked to a specific job",
  match:
    "A joint account with no job has no pay to match a percent of: use a dollar match, or tie it to a job.",
} as const;

/** Why a joint account with no job refuses Payroll Deduction: it has no paycheck. */
export const JOINT_PAYROLL_REFUSED =
  'A joint account with no job has no paycheck to take it from: turn off "Payroll Deduction", or tie it to a job.';

/** The note on a stored joint account with no job set to Payroll Deduction:
 *  it reads as outside payroll. */
export function jointPayrollReadNote(account: string): string {
  return `${account} is a joint account with no job, saved with "Payroll Deduction" on. It has no paycheck, so its yearly contribution counts as paid outside payroll. Turn off "Payroll Deduction" on ${CONTRIBUTION_SETTINGS_PLACE}, or tie it to a job there.`;
}

/** The note on an account set per paycheck that no single pay schedule applies to: it counts as $0. */
export function noPayScheduleNote(account: string): string {
  return `${account} ${NO_PAY_SCHEDULE.why}, so it counts as $0. ${NO_PAY_SCHEDULE.fix}`;
}

/** The note on a person's account set as a percent with no job's pay this year: $0 this year. */
export function noSalaryNote(account: string): string {
  return `${account} is set as a percent of pay, but no current job's salary in the Salary Profile applies to it, so it counts as $0 this year. Tie it to a current job on ${CONTRIBUTION_SETTINGS_PLACE}, give its job a salary in the Salary Profile, or set a dollar amount on ${CONTRIBUTION_PROFILE_PLACE}.`;
}

/** The note on an account whose job has ended: it plans no more money. */
export function endedJobAccountNote(account: string): string {
  return `${account} belongs to a job that has ended, so Ledgr expects no more money in it. If you still pay into it, tie it to a current job on ${CONTRIBUTION_SETTINGS_PLACE}.`;
}

/** The note on an account that pays into a closed tracked account: it counts as $0 from today. */
export function closedAccountNote(account: string): string {
  return `${account} pays into an account that is closed, so it counts as $0 from today. Money already paid into it this year doesn't count toward this year's limit here. If you still pay into it, link it to an open account on ${CONTRIBUTION_SETTINGS_PLACE}.`;
}

/** The note on a percent match whose cap is saved above 100% of pay: it reads as no cap, and
 *  the stored cap is kept. */
export function matchCapAbovePayNote(
  account: string,
  profile: string,
  savedPercent: string,
): string {
  return `${account}'s employer match cap in the Contribution Profile "${profile}" is saved as ${savedPercent}%: it reads as no cap. Fix it on ${CONTRIBUTION_PROFILE_PLACE} with that profile open.`;
}

/** The note on a stored joint account with no job set to a percent: it has no pay, so it counts as $0. */
export function jointPercentReadNote(account: string): string {
  return `${account} is a joint account with no job, saved as a percent of pay or with a match on a percent of its contribution. It has no pay of its own, so it counts as $0. Set a dollar amount on ${CONTRIBUTION_PROFILE_PLACE}, or tie it to a job on ${CONTRIBUTION_SETTINGS_PLACE}.`;
}
