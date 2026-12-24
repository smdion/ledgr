// The savings rate reading's sentence for each verdict: which rate leads and why.

/** In a savings rate's place, Year to date, before the first check of the year. */
export const NO_PAY_YET = "No pay yet";

export const SAVINGS_RATE_SENTENCES = {
  matchCounted: "The savings rate counts the employer match",
  matchLeftOut:
    "The savings rate leaves the employer match out, as the match switch is set",
  matchLeftOutAboveLine:
    "The savings rate leaves the employer match out: the household's pay is at or above the high-income line",
  matchCountedAboveLine:
    "The savings rate counts the employer match, which isn't meaningful at or above the high-income line",
  noPayYet: "No pay counts so far this year, so there's no savings rate yet",
  noPay:
    "There's no pay to divide by in this view, so there's no savings rate: the Paycheck page sets up jobs and contribution accounts",
} as const;
