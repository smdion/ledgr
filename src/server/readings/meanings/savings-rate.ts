/** What each figure of the savings rate reading means, in the Contributions page's words. */
import type { Meaning } from "@/server/tools/figures";
import { SAVINGS_RATE_PAY } from "@/lib/config/display-labels/savings-rate-sentences";

const YEAR = "this tax year's projected full year, not year to date";
const COUNTED =
  "Portfolio money counts only while the Portfolio money counted figure says Yes; otherwise Retirement accounts only.";
const RATE = { glossary: "Savings rate", calculation: "LIM-26" };

/** The labels and meanings of one side's figures (with or without the match). */
function sideMeanings(withMatch: boolean) {
  const what = withMatch
    ? "the household's contributions plus the employer match"
    : "the household's own contributions, employer match left out";
  const label = withMatch ? "with match" : "without match";
  return {
    rate: {
      label: `Savings rate (${label})`,
      means: `${what}, ÷ gross pay (${SAVINGS_RATE_PAY}), for ${YEAR}. ${COUNTED}`,
      ...RATE,
    },
    saved: {
      label: `Total saved (${label})`,
      means: `The dollars the rate counts: ${what}, for ${YEAR}. ${COUNTED}`,
      ...RATE,
    },
    retirementShare: {
      label: `Retirement (${label})`,
      means: `The part of gross pay going to Retirement accounts: ${what}.`,
      ...RATE,
    },
    portfolioShare: {
      label: `Portfolio (${label})`,
      means: `The part of gross pay going to Portfolio (non-retirement) accounts: ${what}. Shown even when the rate leaves Portfolio money out.`,
      ...RATE,
    },
  } satisfies Record<string, Meaning>;
}

export const SAVINGS_RATE_SIDES = {
  withMatch: sideMeanings(true),
  withoutMatch: sideMeanings(false),
};

export const SAVINGS_RATE_MEANINGS = {
  taxYear: {
    label: "Tax year",
    means: "The tax year the rate is for.",
    calculation: "LIM-26",
  },
  pay: {
    label: "Gross pay",
    means: `The ${SAVINGS_RATE_PAY} the rate divides by, for ${YEAR}, of everyone with a current job (a salary of zero included). Someone with no current job adds no pay, but what they pay in outside payroll counts as saved.`,
    ...RATE,
  },
  checkupLight: {
    label: "Financial Checkup light",
    means:
      "The Financial Checkup's light for the rate the saved switches show first: green at or above the first Checkup bar, yellow at or above the second, red below.",
    calculation: "LIM-26",
  },
  greenBar: {
    label: "Checkup green bar",
    means:
      "The household's savings rate at or above which the Checkup's light is green.",
    calculation: "LIM-26",
  },
  yellowBar: {
    label: "Checkup yellow bar",
    means:
      "The household's savings rate at or above which the Checkup's light is yellow; below it, red.",
    calculation: "LIM-26",
  },
  matchLeads: {
    label: "Employer match counted",
    means:
      "Whether the rate the household's saved match switch shows first counts the employer match (on auto it leaves the match out at or above the high-income line).",
    calculation: "LIM-26",
  },
  portfolio: {
    label: "Portfolio money counted",
    means:
      "Whether the rate counts Portfolio (non-retirement) savings: the household's Portfolio switch.",
    calculation: "LIM-26",
  },
  highIncomeLine: {
    label: "High-income line",
    means:
      "The household pay at or above which the auto match switch leaves the employer match out.",
    calculation: "TAX-30",
  },
  atOrAboveLine: {
    label: "Pay at or above the high-income line",
    means: `Whether everyone's pay for ${YEAR} reaches the high-income line.`,
    calculation: "TAX-30",
  },
} satisfies Record<string, Meaning>;
