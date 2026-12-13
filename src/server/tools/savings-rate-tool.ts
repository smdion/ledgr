/** The chat's savings rate tool: the one savings rate reading, at the saved switches, for this
 *  tax year's projected full year, with and without the employer match. */
import { z } from "zod/v4";
import type { HouseholdSavings } from "@/lib/pure/contributions/savings-rate";
import { figure, RATES, type Meaning } from "./figures";
import { untrustedAll } from "./privacy";
import { defineTool } from "./registry";

const YEAR = "this tax year's projected full year, not year to date";
const COUNTED =
  "Portfolio money counts only while counts.portfolioMoney is true; otherwise Retirement accounts only.";
const CALCULATION = { glossary: "Savings rate", calculation: "LIM-26" };

/** The labels and meanings of one side's figures (with or without the match). */
function sideMeanings(withMatch: boolean) {
  const what = withMatch
    ? "the household's contributions plus the employer match"
    : "the household's own contributions, employer match left out";
  const label = withMatch ? "with match" : "without match";
  return {
    rate: {
      label: `Savings rate (${label})`,
      means: `${what}, ÷ gross pay (salary and bonus), for ${YEAR}. ${COUNTED}`,
      ...CALCULATION,
    },
    saved: {
      label: `Total saved (${label})`,
      means: `The dollars the rate counts: ${what}, for ${YEAR}. ${COUNTED}`,
      ...CALCULATION,
    },
    retirementShare: {
      label: `Retirement (${label})`,
      means: `The part of gross pay going to Retirement accounts: ${what}.`,
      ...CALCULATION,
    },
    portfolioShare: {
      label: `Portfolio (${label})`,
      means: `The part of gross pay going to Portfolio (non-retirement) accounts: ${what}. Shown even when the rate leaves Portfolio money out.`,
      ...CALCULATION,
    },
  } satisfies Record<string, Meaning>;
}

const M = {
  taxYear: { label: "Tax year", means: "The tax year the rate is for." },
  pay: {
    label: "Gross pay",
    means: `The salary and bonus the rate divides by, for ${YEAR}, of everyone with a current job (a $0 salary included). Someone with no current job is left out, with their own contributions.`,
  },
  checkupLight: {
    label: "Financial Checkup light",
    means:
      "The Financial Checkup's light for the rate the saved switches show first: green at or above the first of `bars`, yellow at or above the second, red below.",
  },
  bars: {
    label: "Checkup bars",
    means: "The household's two savings rate bars for the Checkup's light.",
  },
  matchLeads: {
    label: "Employer match counted",
    means:
      "Whether the rate the household's saved match switch shows first counts the employer match (on auto it leaves the match out at or above the high-income line).",
  },
  portfolio: {
    label: "Portfolio money counted",
    means:
      "Whether the rate counts Portfolio (non-retirement) savings: the household's Portfolio switch.",
  },
  highIncomeLine: {
    label: "High-income line",
    means:
      "The household pay at or above which the auto match switch leaves the employer match out.",
  },
  atOrAboveLine: {
    label: "Pay at or above the high-income line",
    means: `Whether everyone's pay for ${YEAR} reaches the high-income line.`,
  },
} satisfies Record<string, Meaning>;

type Side = { all: HouseholdSavings; counted: HouseholdSavings };

function sideOf({ all, counted }: Side, withMatch: boolean) {
  const m = sideMeanings(withMatch);
  // A group with no money isn't listed.
  const share = (group: "retirement" | "portfolio") =>
    all.groups
      .filter((g) => g.group === group)
      .reduce((s, g) => s + g.share, 0);
  return {
    rate: figure(counted.rate, m.rate),
    saved: figure(counted.total, m.saved),
    pay: figure(counted.compensation, M.pay),
    retirementShare: figure(share("retirement"), m.retirementShare),
    portfolioShare: figure(share("portfolio"), m.portfolioShare),
  };
}

export const savingsRate = defineTool({
  name: "savings_rate",
  description:
    "Call this for the savings rate: the share of gross pay the household puts into its contribution accounts, for this tax year's projected full year, counted by the household's saved switches as the Contributions page counts it. Lead with `pageSays`. Both `withMatch` and `withoutMatch` are sent; `leads` names the one the saved switches show first (someone's own browser switch can differ), so say which one you give. This is not the Expenses page's \"Savings Rate\" (take-home pay less spending). Each figure carries its meaning in `means`.",
  input: z.strictObject({}),
  procedure: "projection.readings.getSavingsRate",
  // No input: the server reads the saved switches and the projected year.
  args: () => undefined,
  shape: (reading) => {
    const base = {
      ready: reading.leads !== "none",
      pageSays: reading.sentence,
      leads: reading.leads,
      verdict: reading.verdict.kind,
      // Rows the rate counts as $0 or leaves out, as the Contributions page notes them.
      notes: untrustedAll(reading.notes),
    };
    if (reading.leads === "none") return base;
    const { switches } = reading;
    return {
      ...base,
      rates: RATES,
      taxYear: figure(reading.year, M.taxYear),
      counts: {
        employerMatch: figure(!switches.excludeMatch, M.matchLeads),
        portfolioMoney: figure(switches.includePortfolio, M.portfolio),
        highIncomeLine: figure(switches.highIncomeLine, M.highIncomeLine),
        payAtOrAboveLine: figure(switches.highIncome, M.atOrAboveLine),
      },
      checkupLight: figure(reading.verdict.level, M.checkupLight),
      bars: figure(reading.verdict.bars, M.bars),
      withMatch: sideOf(reading.withMatch, true),
      withoutMatch: sideOf(reading.withoutMatch, false),
    };
  },
});
