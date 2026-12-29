/** What each figure of the performance reading means, in the Performance page's words. */
import type { Meaning } from "@/server/tools/figures";

const OF_ROW =
  "The row is the year; the figure is for the category the reading names.";

export const PERFORMANCE_MEANINGS = {
  year: {
    label: "Year",
    means:
      "The year a row of the Annual Performance table is for. The current year isn't finalized: its figures are as of the last Performance update.",
    calculation: "HH-09",
  },
  beginningBalance: {
    label: "Beginning",
    means: `The category's balance at the start of the year. An account added during the year counts at its first balance if the household had it before, so the total can be above last year's ending. One opened that year adds nothing to it. ${OF_ROW}`,
    calculation: "HH-09",
  },
  totalContributions: {
    label: "Total Contributions",
    means: `Money put in during the year, the employee's and the employer's together. ${OF_ROW}`,
    calculation: "HH-09",
  },
  employerContributions: {
    label: "Employer Match",
    means: `The employer's part of the year's contributions. For an ESPP it is the purchase discount. ${OF_ROW}`,
    calculation: "HH-09",
  },
  distributions: {
    label: "Distributions",
    means: `Money taken out during the year. ${OF_ROW}`,
    calculation: "HH-09",
  },
  rollovers: {
    label: "Rollovers",
    means: `Money moved between accounts during the year: positive rolled in, negative rolled out. Gain/Loss and Return count it as a flow. ${OF_ROW}`,
    calculation: "HH-09",
  },
  fees: {
    label: "Fees",
    means: `Fees charged to the accounts during the year. Fund expense ratios aren't here: they are inside the funds' prices and so in Gain/Loss. ${OF_ROW}`,
    calculation: "HH-09",
  },
  yearlyGainLoss: {
    label: "Gain/Loss",
    means: `The year's change in value after contributions, distributions, rollovers and fees: what the investments earned or lost. ${OF_ROW}`,
    calculation: "HH-09",
  },
  endingBalance: {
    label: "Ending",
    means: `The category's balance at the end of the year, from the Performance records. The current year's can lag the latest snapshot. ${OF_ROW}`,
    calculation: "HH-09",
  },
  annualReturnPct: {
    label: "Return",
    means: `The year's rate of return: Gain/Loss over the year's average invested money (the start balance plus half the year's net flows), Simple Dietz. ${OF_ROW}`,
    calculation: "HH-07",
  },
  portfolioValue: {
    label: "Investment Value",
    means:
      "Every investment account's balance in the latest portfolio snapshot, Retirement and Portfolio money together. It can differ from the current year's Ending, which is as of the last Performance update.",
    calculation: "HH-09",
  },
  portfolioValueFromRecords: {
    label: "Investment Value",
    means:
      "No portfolio snapshot is recorded, so the card shows the latest Performance row's Ending for all accounts.",
    calculation: "HH-09",
  },
  mismatchPerformanceTotal: {
    label: "Performance account totals",
    means:
      "The current year's ending balances of the Performance accounts, summed, on the latest snapshot's day.",
    calculation: "HH-10",
  },
  mismatchSnapshotTotal: {
    label: "Portfolio snapshot",
    means:
      "The latest portfolio snapshot's total, recorded on the same day as the Performance update.",
    calculation: "HH-10",
  },
  lifetimeGains: {
    label: "Lifetime Gains",
    means:
      "Investment gains (or losses) across every recorded year, for all accounts together, apart from the money put in.",
    calculation: "HH-09",
  },
  lifetimeContributions: {
    label: "Lifetime Contributions",
    means:
      "Money put in across every recorded year, the employee's and the employer's together, for all accounts.",
    calculation: "HH-09",
  },
  lifetimeMatch: {
    label: "Lifetime Match",
    means:
      "The employer's contributions across every recorded year, for all accounts.",
    calculation: "HH-09",
  },
  lifetimeFees: {
    label: "Lifetime Account fees",
    means:
      "Fees charged to the accounts across every recorded year. Fund expense ratios aren't included: they are inside the funds' prices.",
    calculation: "HH-09",
  },
} satisfies Record<string, Meaning>;

export const CURRENT_YEAR_SAYS =
  "In progress: this year isn't finalized, so its figures are as of the last Performance update.";

export const NOTHING_TYPED_SAYS =
  "Nobody has entered this year's money in and out, fees or gain yet, so they and the return are missing.";

export const NO_PERFORMANCE_SAYS =
  "No year has Performance records yet. Add portfolio snapshots, then update Performance.";

export const NOT_HELD_SAYS =
  "The household's Performance records hold no accounts in this category.";
