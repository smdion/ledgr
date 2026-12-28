/** What each figure of the year reading means, in the words of the Retirement page chart's year
 *  box. */
import {
  LOST_MONEY_LABEL,
  YEAR_READING_LABELS as L,
} from "@/lib/config/display-labels/retirement-projection";
import { UNMET_PART_LABEL, unmetBasisNote } from "@/lib/config/display-labels";
import { SIMULATION_BANDS } from "@/lib/config/display-labels/simulation-runs";
import { RETIREMENT_PAGE_BAND } from "@/lib/config/retirement-page-view";
import type { Meaning } from "@/server/tools/figures";
import { PLAN_SETTINGS_MEANINGS as M } from "./plan-settings";

const SCOPE =
  "Retirement money only (Portfolio money left out), the same scope as the Retirement page's fixed-return plan and its Simulation.";

const money = (label: string, means: string, glossary?: string): Meaning => ({
  label,
  means,
  ...(glossary && { glossary }),
  calculation: "ENG-45",
});
/** The band the Retirement page shows: its name, and the share of runs each edge leaves out. */
export const BAND = SIMULATION_BANDS[RETIREMENT_PAGE_BAND];
const sim = (label: string) => `${label}, ${L.simMedian}`;
const plan = (label: string) => `${label}, ${L.yourRate}`;
const GAP = "A paycheck is gone";
const unmetPart = (part: keyof typeof UNMET_PART_LABEL, why: string) =>
  money(
    `Unmet need: ${UNMET_PART_LABEL[part]} could cover`,
    `The part of the unmet need the routing left out ${why}. It can overlap the other part, so never add the two.`,
  );
const exampleRun = (run: keyof typeof L.exampleRuns) =>
  money(
    L.exampleRuns[run],
    `One real Simulation run's year-end balance, a run the Balance chart's Example runs switch draws, picked once by its end balance. One possible path, not a forecast. ${SCOPE}`,
  );

export const YEAR_MEANINGS = {
  year: {
    label: "Year",
    means: "The calendar year this reading is for.",
    calculation: "ENG-04",
  },
  firstYear: {
    label: "First year",
    means: "The plan's first year.",
    calculation: "ENG-04",
  },
  lastYear: {
    label: "Last year",
    means: "The plan's last year.",
    calculation: "ENG-04",
  },
  retired: {
    label: "Retired",
    means:
      "Yes in the plan's retirement years: withdrawals by plan have started. A working year can still draw from accounts to cover a paycheck gap.",
    calculation: "ENG-04",
  },
  fixedReturnPlan: money(
    L.fixedReturnPlan,
    `The year-end balance at the plan's fixed return rates (the Projection). ${SCOPE}`,
    "Fixed returns vs Simulation",
  ),
  median: money(
    L.simMedian,
    `The median year-end balance across the Simulation's runs. ${SCOPE}`,
    "Fixed returns vs Simulation",
  ),
  bandLow: money(
    `${BAND.name}, low`,
    `The year-end balance ${BAND.tail} of the Simulation's runs end below: the bottom of the band "${BAND.name}". ${SCOPE}`,
    "Band",
  ),
  bandHigh: money(
    `${BAND.name}, high`,
    `The year-end balance ${BAND.tail} of the Simulation's runs end above: the top of the band "${BAND.name}". ${SCOPE}`,
    "Band",
  ),
  runLow: exampleRun("low"),
  runMiddle: exampleRun("middle"),
  runHigh: exampleRun("high"),
  negativeReturnShare: {
    label: LOST_MONEY_LABEL,
    means:
      "The share of the Simulation's runs whose market return this year was below zero. One drawn return a year for every account, so it has no account scope.",
    calculation: "ENG-45",
  },
  returnRate: {
    label: plan(L.rates.return),
    means:
      "The Projection's yearly return this year, nominal, from the growth rate table by age.",
    calculation: "ENG-45",
  },
  returnDrawn: {
    label: sim(L.rates.return),
    means:
      "The median return the Simulation drew this year from the investment mix, so it can differ from the plan's rate.",
    calculation: "ENG-45",
  },
  inflationRate: { ...M.inflation, label: plan(L.rates.inflation) },
  inflationDrawn: {
    label: sim(L.rates.inflation),
    means: "The median inflation the Simulation drew this year.",
    calculation: "ENG-45",
  },
  salaryRaiseRate: {
    ...M.salaryRaise,
    label: plan(L.rates.salaryRaise),
    means:
      "The household's yearly salary raise. \"Follow inflation\": no raise is typed, so salary grows with the plan's inflation, and in the Simulation with each run's own. The Simulation draws no separate salary raise.",
  },
  spendingRaiseRate: { ...M.spendingRaise, label: plan(L.rates.spendingRaise) },
  spendingRaiseDrawn: {
    label: sim(L.rates.spendingRaise),
    means: "The median spending raise across the Simulation's runs this year.",
    calculation: "ENG-45",
  },
  gapPayIn: money(
    `${GAP}: in, pay and benefits`,
    "A working year with a paycheck gone: the pay and Social Security that came in.",
  ),
  gapFromAccounts: money(
    `${GAP}: in, from accounts`,
    "The withdrawal from retirement accounts for spending and any RMD, before tax. A one-time expense's draw is not in it.",
  ),
  gapSaved: money(
    `${GAP}: out, into accounts (match included)`,
    "What was still saved to retirement accounts, the employer match included.",
  ),
  gapSpendingCut: money(
    `${GAP}: spending under budget`,
    "Spending that wasn't covered: the household chose not to withdraw for it.",
  ),
  withdrawal: money(
    L.withdrawal,
    "This year's withdrawal from retirement accounts, before tax.",
  ),
  socialSecurity: money(
    "Social Security income",
    "The household's Social Security this year.",
  ),
  socialSecurityStarts: {
    label: "Social Security begins",
    means: "Yes in the first year Social Security is paid.",
    calculation: "ENG-45",
  },
  rmd: money(
    "RMD (required withdrawal)",
    "The required minimum withdrawal this year. The withdrawal meets it in full unless an RMD shortfall is sent.",
  ),
  rmdStarts: {
    label: "RMDs begin",
    means: "Yes in the first year an RMD is required.",
    calculation: "ENG-45",
  },
  rmdMet: money(
    "RMD met",
    "The part of this year's RMD the withdrawals met, sent when they met only part of it.",
  ),
  rmdShortfall: money(
    "RMD shortfall",
    "Required withdrawal that couldn't be taken this year: it risks the IRS excise tax on a missed required withdrawal.",
  ),
  qcd: money(
    "QCD to charity",
    "Giving from an IRA this year (a qualified charitable distribution).",
  ),
  unmetNeed: money("Unmet need", "Spending left unfunded this year."),
  unmetNeedBeforeTax: money(
    `Unmet need${unmetBasisNote("before_tax")}`,
    "The portfolio withdrawal this year couldn't make, before tax: a strategy sized the year's withdrawal from the balance.",
  ),
  unmetNonRetirement: unmetPart(
    "nonRetirement",
    "because it is Portfolio money",
  ),
  unmetPenaltyAvoided: unmetPart(
    "penaltyAvoided",
    "to avoid an early-withdrawal penalty",
  ),
  strategyAction: {
    label: "Strategy",
    means:
      "The withdrawal strategy's guardrail or clamp step this year, as the engine names it.",
    calculation: "ENG-45",
  },
} satisfies Record<string, Meaning>;

/** What the year reading leaves out when people's salary raises differ. */
export const SALARY_BY_PERSON =
  "Each person's own salary raise, when they differ: plan_settings reads them.";

/** Why a year the plan covers has no Simulation figures from a run that exists. */
export const NO_BAND =
  "The last Simulation run has no balances for this year, so this year has only the fixed-return plan.";

/** What the year box shows that the year reading doesn't hold. */
export const YEAR_BOX_ONLY =
  "The year box's reinvested-money lines and its note on why an account was drawn: this reading doesn't carry them.";

/** Why a year outside the plan has no reading. */
export const OUT_OF_RANGE =
  "This year is outside the plan's years. The figures sent are the plan's first and last year.";
