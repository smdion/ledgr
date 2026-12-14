/** What each figure of the chat's Coast FIRE tool means, in the Retirement
 *  page's words. */
import { THE_FIXED_RETURN_PLAN } from "@/lib/config/display-labels";
import { SUSTAINABLE_WITHDRAWAL_LABEL } from "@/lib/config/display-labels/withdrawal";
import type { Meaning } from "@/server/tools/figures";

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
    label: `${SUSTAINABLE_WITHDRAWAL_LABEL}, Coast FIRE run`,
    means: `The first retirement year's withdrawal from retirement accounts, before tax, in ${THE_FIXED_RETURN_PLAN}'s Coast FIRE run: spending less Social Security, plus tax. Given only when the plan has a year of withdrawals. Today's dollars.`,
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
