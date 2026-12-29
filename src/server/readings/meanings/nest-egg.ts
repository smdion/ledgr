/** What each figure of the nest egg reading means, in the Retirement page's words. */
import type { Meaning } from "@/server/tools/figures";

const NEST_EGG =
  "Retirement money at the retirement age; once already retired, this year's closing balance, which the Retirement page names Investments at Year End. The Dashboard's Retirement card shows the same figure.";
const END =
  "The balance in retirement accounts in the plan's last projected year, as the Retirement page counts it.";
const PEAK =
  "The highest year-end balance in retirement accounts over the plan, as the Retirement page counts it.";
const FIXED_TODAY =
  "At fixed returns, deflated at the plan's inflation as the page does.";
const FIXED_NOMINAL = "At fixed returns, not deflated.";
const MEDIAN =
  "The median over the trials of the last Simulation run for today's saved settings, each in its trial's today's dollars.";
const RANGE =
  "The Simulation's range: half of the last run's trials end between the low and the high figure, each in its trial's today's dollars.";

/** The five figures of one point: at fixed returns in both dollars, the Simulation's three. */
const pointMeanings = (label: string, what: string) => ({
  fixed: { label, means: `${what} ${FIXED_TODAY}`, calculation: "SIM-24" },
  fixedNominal: {
    label,
    means: `${what} ${FIXED_NOMINAL}`,
    calculation: "ENG-22",
  },
  median: { label, means: `${what} ${MEDIAN}`, calculation: "SIM-13" },
  low: {
    label: `${label} range, low`,
    means: `${what} ${RANGE} This is the low figure: a quarter of the trials end below it.`,
    calculation: "SIM-12",
  },
  high: {
    label: `${label} range, high`,
    means: `${what} ${RANGE} This is the high figure: a quarter of the trials end above it.`,
    calculation: "SIM-12",
  },
});

export const NEST_EGG_MEANINGS = {
  nestEggYear: {
    label: "Nest Egg at Retirement year",
    means:
      "The year the nest egg is for: the retirement year, or this year once already retired.",
    calculation: "ENG-22",
  },
  nestEgg: pointMeanings("Nest Egg at Retirement", NEST_EGG),
  endYear: {
    label: "End Balance year",
    means: "The plan's last projected year.",
    calculation: "ENG-22",
  },
  endBalance: pointMeanings("End Balance", END),
  peakYear: {
    label: "Peak Balance year",
    means:
      "The year the deflated Peak Balance is for. The balance not deflated can peak in another year, which its own figure carries.",
    calculation: "ENG-22",
  },
  peak: {
    label: "Peak Balance",
    means: `${PEAK} ${FIXED_TODAY}`,
    calculation: "SIM-24",
  },
  peakNominal: {
    label: "Peak Balance",
    means: `${PEAK} ${FIXED_NOMINAL}`,
    calculation: "ENG-22",
  },
} satisfies Record<string, Meaning | Record<string, Meaning>>;
