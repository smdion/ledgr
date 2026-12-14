/** What each figure of the plan settings reading means, in the Retirement page's and Settings'
 *  words. */
import type { SpendingRule } from "@/lib/config/withdrawal-strategies";
import { RAISE_WORDS } from "@/lib/config/display-labels";
import type { Meaning } from "@/server/tools/figures";

export const DOLLARS =
  "nominal is in the dollars of its year; today is in today's dollars, deflated by the plan's inflation as the Retirement page does.";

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
  retirementBudgetYear1: {
    label: "Retirement budget, first retirement year",
    means: `The Retirement budget in the first year of withdrawals, after tax, Social Security included, as a whole year's amount even when that year is part retired. ${DOLLARS}`,
    glossary: "Retirement budget",
    calculation: "ENG-23",
  },
  runsOutYear: {
    label: "Retirement money runs out",
    means:
      "The year retirement money runs out in the Projection; null when it never does. Running out with no later need unmet still holds (Social Security covers the rest, or the last year spends it down).",
    calculation: "SIM-10",
  },
  accountEmptied: {
    label: "Account emptied",
    means: "The year this kind of retirement account is drawn to $0.",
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
      "The Projection's yearly return, nominal, from the return table at the primary person's age: the plan's first year. Null: the table has no row there.",
    calculation: "ENG-06",
  },
  returnAfterStart: {
    label: "Return rate in retirement",
    means:
      "The Projection's yearly return, nominal, from the return table at the primary person's age, the year after withdrawals start: its last row at or before that age. Null: the table has no row at or before it.",
    calculation: "ENG-06",
  },
  strategy: {
    label: "Withdrawal strategy",
    means: "How the Projection sets each retirement year's spending.",
  },
  filingStatus: {
    label: "Filing status",
    means: "The tax filing status the Projection's years file under.",
  },
  filingStatusQss: {
    label: "Filing status",
    means:
      "Qualifying surviving spouse on the household's return; the Projection's years file as Single.",
    glossary: "QSS",
  },
} satisfies Record<string, Meaning>;

const YEAR_ONE: Record<SpendingRule["yearOne"], string> = {
  budget: "Year 1 spends the Retirement budget.",
  budget_anchor:
    "Year 1 spends the Retirement budget; its withdrawal rate sets the guardrails.",
  own_percent:
    "Year 1 withdraws the strategy's own Withdrawal % of the retirement balance.",
  formula:
    "Year 1 is set by a formula on the retirement balance (an IRS factor or an age table).",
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
