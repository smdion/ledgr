/** What each figure of the withdrawal reading means, in the Retirement page's words. */
import {
  SIMULATED_SPENDING_LABEL,
  SUSTAINABLE_WITHDRAWAL_LABEL,
} from "@/lib/config/display-labels/withdrawal";
import type { Meaning } from "@/server/tools/figures";

const YEAR_ONE =
  "The first retirement year's withdrawal from retirement accounts, before tax. It is that year's spending less Social Security, plus the tax on the withdrawal, as a whole year's amount. Not a safe-withdrawal-rate figure; given even when the plan fails. The first year only: under a strategy whose spending varies, later years' withdrawals differ.";

export const WITHDRAWAL_MEANINGS = {
  yearOne: {
    label: SUSTAINABLE_WITHDRAWAL_LABEL,
    means: `${YEAR_ONE} In today's dollars, deflated by that year's price level as the Retirement page does.`,
    calculation: "ENG-26",
  },
  yearOneNominal: {
    label: SUSTAINABLE_WITHDRAWAL_LABEL,
    means: `${YEAR_ONE} In that year's dollars.`,
    calculation: "ENG-26",
  },
  firstSpendingYear: {
    label: "First year of the sustainable withdrawal",
    means:
      "The first year that spends from retirement money: the year the sustainable withdrawal is for.",
    calculation: "ENG-26",
  },
  simulatedMedian: {
    label: SIMULATED_SPENDING_LABEL,
    means:
      "The median of the first retirement year's withdrawal from retirement accounts before tax, over the trials of the last run for today's saved settings. Each trial's withdrawal is spending less Social Security, plus the tax on it, as a whole year's amount in its trial's today's dollars. It is not a tested amount: it says nothing about whether that spending lasts, and failing trials count too. With a fixed budget it stays close to the first year's figure.",
    calculation: "ENG-26",
  },
} satisfies Record<string, Meaning>;
