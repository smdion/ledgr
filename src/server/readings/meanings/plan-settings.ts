/** What each figure of the plan settings reading means, in the Retirement page's and Settings'
 *  words. */
import type { SpendingRule } from "@/lib/config/withdrawal-strategies";
import { RAISE_WORDS } from "@/lib/config/display-labels";
import { WORST_RUNS } from "@/lib/config/display-labels/simulation-runs";
import type { SimulationReturnCentre } from "@/lib/constants/simulation-return-centre";
import type { Meaning } from "@/server/tools/figures";

const TODAY =
  "In today's dollars, deflated by the plan's inflation as the Retirement page does.";
const NOMINAL = "In the dollars of its year.";
const strategySetting: Meaning = {
  label: "Strategy setting",
  means:
    "One of the withdrawal strategy's settings, named by its row, as Settings → Retirement shows it.",
  calculation: "WDR-17",
};
const budgetYearOne = (dollars: string): Meaning => ({
  label: "Retirement budget, first retirement year",
  means: `The Retirement budget in the first year of withdrawals, after tax, Social Security included, as a whole year's amount even when that year is part retired. ${dollars}`,
  glossary: "Retirement budget",
  calculation: "ENG-23",
});

export const PLAN_SETTINGS_MEANINGS = {
  withdrawalsStart: {
    label: "Withdrawals start",
    means:
      "The first year of withdrawals: the year the last person with a job retires. Not each person's own retirement year.",
    calculation: "ENG-04",
  },
  retirementYear: {
    label: "Planned retirement year",
    means:
      "This person's planned retirement year: the year they reach the retirement age the household set. A setting, not the earliest year they could stop working; Ledgr doesn't work one out.",
    calculation: "ENG-04",
  },
  salaryRaise: {
    label: RAISE_WORDS.salary,
    means:
      "This person's yearly salary raise. Each person has their own. Not set: their salary doesn't grow.",
    calculation: "ENG-08",
  },
  retirementBudgetYear1: budgetYearOne(TODAY),
  retirementBudgetYear1Nominal: budgetYearOne(NOMINAL),
  runsOutYear: {
    label: "Retirement money runs out",
    means:
      "The year Retirement money runs out at fixed returns; left out when it never does. Running out with no later need unmet still holds (Social Security covers the rest, or the last year spends it down).",
    calculation: "ENG-27",
  },
  accountEmptied: {
    label: "Account emptied",
    means:
      "The year this account type, or its Traditional or Roth part, named by its row, is drawn to zero at fixed returns.",
    calculation: "ENG-27",
  },
  inflation: {
    label: "Inflation",
    means:
      "The plan's inflation rate, one rate for every year, before and after retirement. It grows prices, tax brackets and Social Security.",
    calculation: "ENG-09",
  },
  spendingRaise: {
    label: `${RAISE_WORDS.spending} ${RAISE_WORDS.inDollars}`,
    means:
      'How fast retirement spending grows each year, in dollars, in place of inflation, under this strategy. Not an inflation rate. "follows inflation": spending grows with the plan\'s inflation.',
    calculation: "ENG-09",
  },
  returnNow: {
    label: "Return rate now",
    means:
      "The fixed-return plan's yearly return, nominal, from the return table at the primary person's age: the plan's first year. Left out when the table has no row there.",
    calculation: "ENG-06",
  },
  returnAfterStart: {
    label: "Return rate in retirement",
    means:
      "The fixed-return plan's yearly return, nominal, from the return table at the primary person's age, the year after withdrawals start: its last row at or before that age. Left out when the table has none.",
    calculation: "ENG-06",
  },
  returnTableRow: {
    label: "Return rate from this age",
    means:
      "One row of the return table: the yearly return, nominal, from the row's age until the next row's. Rows before today's age are left out, except the one in force today.",
    calculation: "ENG-06",
  },
  strategy: {
    label: "Withdrawal strategy",
    means: "How the fixed-return plan sets each retirement year's spending.",
    calculation: "WDR-17",
  },
  spendingRule: {
    label: "How the strategy spends",
    means: "The withdrawal strategy's spending rule, in Ledgr's words.",
    calculation: "WDR-17",
  },
  strategyRate: strategySetting,
  strategyNumber: strategySetting,
  strategySwitch: strategySetting,
  filingStatus: {
    label: "Filing status",
    means: "The tax filing status the fixed-return plan's years file under.",
    calculation: "TAX-24",
  },
  filingStatusQss: {
    label: "Filing status",
    means:
      "Qualifying surviving spouse on the household's return; the fixed-return plan's years file as Single.",
    glossary: "QSS",
    calculation: "TAX-24",
  },
  preset: {
    label: "Simulation preset",
    means:
      "The Simulation's preset: how its asset classes' returns and volatility are set. Custom is the household's own values.",
    calculation: "SIM-16",
  },
  returnCentre: {
    label: "Simulation returns",
    means:
      "What a typical Simulation run compounds at. Your table: the return table's rate at each age, as the fixed-return plan does, with the preset setting only how much returns swing. Preset's: the preset's own asset-class returns.",
    calculation: "SIM-28",
  },
  mixWeight: {
    label: "Current allocation",
    means:
      "This asset class's share of today's mix, named by its row, on the Simulation's glide path. Classes with no share are left out.",
    calculation: "SIM-05",
  },
  blendedReturn: {
    label: "Blended Return",
    means:
      "The average yearly return of today's mix: its asset classes' returns, weighted by the glide path (moved to your return table's level when the Simulation is centred on it). A typical run compounds below it, because yearly swings cost growth.",
    calculation: "SIM-18",
  },
  blendedVolatility: {
    label: "Blended Volatility",
    means:
      "The standard deviation of the mix's yearly return, counting how the asset classes move together.",
    calculation: "SIM-18",
  },
  simulationInflation: {
    label: "Your Inflation",
    means:
      "The inflation rate each Simulation trial varies around: the plan's own rate.",
    calculation: "ENG-09",
  },
  inflationSpread: {
    label: "Stochastic Inflation",
    means:
      "How much each trial's inflation varies around the plan's rate: its standard deviation a year.",
    calculation: "SIM-07",
  },
  budgetBuyingPower: {
    label: "Retirement budget's buying power at the end",
    means:
      "What the Retirement budget buys in the plan's last year, as a share of what it buys in the first retirement year that spends, in today's dollars. Under a strategy that raises spending each year, the budget grows by the Simulation's Spending raise while prices grow by the Simulation's inflation. A raise below inflation buys a little less each year. It shows what the raise alone does: a typed budget figure or a loan paid off changes the budget on its own.",
    glossary: "Retirement budget",
    calculation: "SIM-30",
  },
  budgetBuyingPowerYear: {
    label: "Plan's last year",
    means:
      "The year the Retirement budget's buying power is read: the plan's last year.",
    calculation: "SIM-30",
  },
  deepestCut: {
    label: `Deepest cut in ${WORST_RUNS}`,
    means:
      "How far the withdrawal strategy took spending below the Retirement budget at its lowest point, as a share of the budget: the median of that deepest cut over the tenth of Simulation runs that cut deepest. A year that runs short counts as the whole budget cut. A run that cuts spending but keeps money counts as a success.",
    glossary: "Retirement budget",
    calculation: "SIM-29",
  },
} satisfies Record<string, Meaning>;

/** The two choices as the Retirement page's Returns control names them. */
export const RETURN_CENTRE_LABELS: Record<SimulationReturnCentre, string> = {
  table: "Your table",
  preset: "Preset's",
};

const YEAR_ONE: Record<SpendingRule["yearOne"], string> = {
  budget: "The first year spends the Retirement budget.",
  budget_anchor:
    "The first year spends the Retirement budget; its withdrawal rate sets the guardrails.",
  own_percent:
    "The first year withdraws the strategy's own Withdrawal % of the retirement balance.",
  formula:
    "The first year is set by a formula on the retirement balance (an IRS factor or an age table).",
};
const LATER_YEARS: Record<SpendingRule["laterYears"], string> = {
  raise: "Later years raise last year's spending by the Spending raise.",
  inflation: "Later years grow spending with inflation, less any decline.",
  balance: "Later years are sized again from the retirement balance.",
};

/** A strategy's spending rule in words. */
export function spendingRuleText(rule: SpendingRule): string {
  const until =
    rule.budgetUntil === "rmd_age"
      ? " Until each owner's RMD age, it spends the Retirement budget grown by inflation."
      : "";
  return `${YEAR_ONE[rule.yearOne]} ${LATER_YEARS[rule.laterYears]}${until}`;
}
