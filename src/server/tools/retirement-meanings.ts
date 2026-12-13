/** What each figure of the chat's Projection and Coast FIRE tools means,
 *  in the Retirement page's words. */
import type { PlanFailureReason } from "@/lib/pure/retirement/plan-outcome";
import type { SpendingRule } from "@/lib/config/withdrawal-strategies";
import {
  RAISE_WORDS,
  THE_FIXED_RETURN_PLAN,
} from "@/lib/config/display-labels";
import { SIMULATED_SPENDING_LABEL } from "@/lib/config/display-labels/withdrawal";
import { SIMULATION_NOT_CONFIGURED_MESSAGE } from "@/lib/pure/simulation/not-configured";
import { NO_RETURN_RATE_MESSAGE } from "@/lib/pure/simulation/return-rate-breakpoints";
import type { Meaning } from "./figures";

const DOLLARS =
  "nominal is in the dollars of its year; today is in today's dollars, deflated by the plan's inflation as the Retirement page does.";

export const RUN =
  "The Projection: one path at the plan's fixed return rates, from the active profiles' saved settings. Not the Simulation, whose success rate is the Retirement page's headline (retirement_verdict reads it).";

/** Why a retirement figure isn't ready, in the pages' words, and where it is set up. */
export const NOT_READY = {
  not_set_up:
    "Not set up: add a person and configure retirement settings (Settings → General: People, then Retirement) to see the Projection.",
  no_return_rate: `${NO_RETURN_RATE_MESSAGE} Return rates are in Settings → Reference Data → Return Rates.`,
  ...SIMULATION_NOT_CONFIGURED_MESSAGE,
};

/** A plan the page can't run yet: its code and what sets it up. */
export function notReady(why: keyof typeof NOT_READY | null | undefined) {
  const code = why ?? "not_set_up";
  return { ready: false as const, why: code, answer: NOT_READY[code] };
}

export const PROJECTION_LEFT_OUT = [
  "Whether the plan is on track, whether the Projection holds and the year it fails, and the Simulation's success rate (Portfolio Survival): retirement_verdict reads them.",
  "Portfolio money (savings outside retirement accounts): retirement figures leave it out on purpose.",
  "Any one year's balances, rates and flows: year_detail reads one year, as the Retirement page's chart shows it.",
];

export const RETIREMENT_MEANINGS = {
  holds: {
    label: "Projection holds",
    means:
      "Yes when retirement money lasts to the plan's end and every year's spending is met, at fixed returns. A plan that holds here can still fail in many Simulation trials.",
    glossary: "Fixed returns vs Simulation",
    calculation: "SIM-10",
  },
  failureYear: {
    label: "Fails in",
    means: "The first year the Projection can't fund spending.",
    calculation: "SIM-10",
  },
  failureReason: {
    label: "Why it fails",
    means: "Why that year's spending can't be funded.",
    calculation: "SIM-10",
  },
  withdrawalsStart: {
    label: "Withdrawals start",
    means:
      "The first year of withdrawals: the year the last person with a job retires. Not each person's own retirement year.",
    calculation: "ENG-04",
  },
  firstSpendingYear: {
    label: "Year 1 of the sustainable withdrawal",
    means:
      "The first year that spends from retirement money: the year the sustainable withdrawal is for.",
    calculation: "ENG-26",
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
  retirementBalanceAtStart: {
    label: "Retirement money when withdrawals start",
    means: `Retirement accounts' balance in the year withdrawals start; Portfolio money left out. ${DOLLARS}`,
    glossary: "Retirement vs Portfolio money",
    calculation: "ENG-22",
  },
  retirementBalanceAtEnd: {
    label: "Retirement money at the plan's end",
    means: `Retirement accounts' balance in the plan's last year; Portfolio money left out. ${DOLLARS}`,
    glossary: "Retirement vs Portfolio money",
    calculation: "ENG-22",
  },
  sustainableWithdrawal: {
    label: "Sustainable withdrawal (before tax)",
    means: `Year 1's withdrawal from retirement accounts, before tax: the first retirement year's spending less Social Security, plus the tax on the withdrawal, as a whole year's amount. Not a safe-withdrawal-rate figure; given even when the plan fails. ${DOLLARS}`,
    calculation: "ENG-26",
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

export const FAILURE_REASONS: Record<PlanFailureReason, string> = {
  depleted: "Retirement money runs out while spending is still needed.",
  penaltyGap:
    "The money left is locked behind early-withdrawal penalties, so spending falls short.",
  shortfall: "A year's spending can't be fully funded.",
};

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

export const SIMULATION_MEANINGS = {
  successRate: {
    label: "Portfolio Survival",
    means:
      "The share of the Simulation's trials (random returns) in which retirement money lasts while it's needed and every year's spending is met. The Retirement page's headline, from the last run for today's saved settings at the default Simulation settings, as the dashboard's Retirement card reads it.",
    glossary: "Success rate",
    calculation: "SIM-09",
  },
  meetsBar: {
    label: "Clears Ledgr's bar",
    means:
      "Yes when Portfolio Survival is at or above Ledgr's bar. It is the Simulation's half of the verdict only; the page's colours are notes, not verdicts.",
    glossary: "Success rate",
    calculation: "SIM-09",
  },
  failureYear: {
    label: "Failing trials fail around",
    means:
      "The median year the Simulation's failing trials first can't fund spending; absent when fewer than 5% of trials fail.",
    calculation: "SIM-09",
  },
  failureReason: {
    label: "Why trials fail",
    means: "The most common reason among the failing trials.",
    calculation: "SIM-09",
  },
  bar: {
    label: "Ledgr's bar",
    means: "The success rate a Simulation run must reach to pass.",
    glossary: "Success rate",
    calculation: "SIM-09",
  },
  sustainableSpending: {
    label: SIMULATED_SPENDING_LABEL,
    means:
      "The median, over the trials of the last run for today's saved settings, of year 1's withdrawal from retirement accounts before tax (spending less Social Security, plus the tax on the withdrawal, as a whole year's amount), each in its trial's today's dollars. It is not a tested amount: it says nothing about whether that spending lasts, and failing trials count too. With a fixed budget it stays close to year 1's figure.",
    calculation: "ENG-26",
  },
  ranAt: {
    label: "Simulation run at",
    means:
      "When this run was made (UTC). It is read only while today's saved settings still match it.",
  },
} satisfies Record<string, Meaning>;

export const COAST_MEANINGS = {
  stopYear: {
    label: "Contributions could stop in",
    means:
      "The year everyone's contributions and employer match could stop with retirement still working to the plan's end. One year for the whole household.",
    glossary: "Coast FIRE",
    calculation: "ENG-31",
  },
  todayYear: {
    label: "Contributions could stop",
    means:
      "Today: contributions could stop now. This is the plan's first year.",
    calculation: "ENG-31",
  },
  successRate: {
    label: "Success rate stopping in that year",
    means:
      "The share of the Simulation's trials in which the plan holds to its end when contributions stop in the Simulation's year (today, if that passes).",
    glossary: "Success rate",
    calculation: "ENG-31",
  },
  stopNowSuccessRate: {
    label: "Success rate stopping today",
    means:
      "The share of the Simulation's trials in which the plan holds to its end when contributions stop today.",
    glossary: "Success rate",
    calculation: "ENG-31",
  },
  stopTodayShortRate: {
    label: "Trials short before 59½",
    means:
      "Of the trials that stop contributions today, the share short of money before 59½ because savings with an early-withdrawal penalty stay untouched.",
    calculation: "ENG-31",
  },
  stopTodayShortfall: {
    label: "Median shortfall before 59½",
    means: "The median shortfall among those trials. Today's dollars.",
    calculation: "ENG-31",
  },
  sustainableWithdrawal: {
    label: "Sustainable withdrawal (before tax), Coast FIRE run",
    means: `Year 1's withdrawal from retirement accounts, before tax, in ${THE_FIXED_RETURN_PLAN}'s Coast FIRE run: spending less Social Security, plus tax. With no year of withdrawals, the balance × withdrawal rate instead. Today's dollars.`,
    calculation: "ENG-30",
  },
  spending: {
    label: "Spending in the first retirement year",
    means: `The strategy's spending in the first year of withdrawals, after tax, in ${THE_FIXED_RETURN_PLAN}'s Coast FIRE run. Today's dollars.`,
    calculation: "ENG-30",
  },
  balanceAtEnd: {
    label: "Retirement money at the plan's end",
    means: `Retirement accounts' balance in the plan's last year, in ${THE_FIXED_RETURN_PLAN}'s Coast FIRE run; Portfolio money left out. Today's dollars.`,
    glossary: "Retirement vs Portfolio money",
    calculation: "ENG-30",
  },
} satisfies Record<string, Meaning>;
