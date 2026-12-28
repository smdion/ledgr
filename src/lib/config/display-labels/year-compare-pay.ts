// Compare Years' Pay card: its row names and the lines around its table.

export const YEAR_COMPARE_PAY_ROWS = {
  takeHome: "Take-home pay (estimate)",
  salary: "Salary",
  bonus: "Bonus",
} as const;

export const TAKE_HOME_SAYS =
  "Take-home pay is Ledgr's estimate for the whole year, after federal taxes and paycheck deductions. State and local income taxes aren't taken out. Closing a year keeps that day's estimate. Gross income is under Taxes.";

/** This year's pay, for anyone with no pay entered on Historical for it. */
export const payEstimateSays = (year: number) =>
  `${year}'s pay is Ledgr's estimate for the whole year: each job's paychecks and expected bonus, from its first day to its last.`;

export const takeHomeTaxYearSays = (year: number, taxYear: number) =>
  `${year}'s take-home pay uses ${taxYear}'s tax tables.`;

export const TAKE_HOME_NO_CHANGE =
  "Take-home pay shows no change, because the estimate is incomplete for at least one of the years.";

export const takeHomeUnreadableSays = (year: number) =>
  `The take-home pay recorded when ${year} was closed can't be read.`;

/** Where the year in progress's estimate is: this card has closed years' only. */
export const takeHomeNowSays = (year: number) =>
  `${year}'s take-home pay is on the Dashboard's Household Income card, in the Projected view.`;

/** A note the Paycheck page showed on the day the year was closed. */
export const notedAtClose = (year: number, note: string) =>
  `Noted when ${year} was closed: ${note}`;

/** By the close record's reason (`TakeHomeGap`). */
const GAP_WORDS = {
  payNotSetUp: (p: string) =>
    `leaves out ${p}'s job, whose pay isn't fully set up`,
  startedThisYear: (p: string) =>
    `counts ${p}'s pay from the start of their job only`,
  bonusNotCounted: (p: string) =>
    `leaves out a bonus of ${p}'s that has no pay date`,
  otherJobNotPriced: (p: string) =>
    `leaves out another job of ${p}'s that Ledgr couldn't work out`,
  contributionNotSet: (p: string) =>
    `can read high, because a contribution account of ${p}'s has no amount set`,
};

export const takeHomeGapSays = (
  year: number,
  person: string,
  gap: keyof typeof GAP_WORDS,
) => `${year}'s take-home pay ${GAP_WORDS[gap](person)}.`;
