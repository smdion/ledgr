/** What each figure of the strategy comparison reading means, in the comparison table's words. */
import type { Meaning } from "@/server/tools/figures";

const ROW =
  "Its row names the strategy; every other setting is the household's saved plan, the active strategy with its own settings and each other one with its defaults and the saved Social Security choice.";
const calculation = "WDR-19";

export const STRATEGY_COMPARISON_MEANINGS = {
  fallsShort: {
    label: "Falls Short",
    means: `Whether the strategy's plan at fixed returns falls short before its end. ${ROW}`,
    calculation,
  },
  fallsShortYear: {
    label: "Falls Short (year)",
    means: `The first year the strategy's plan at fixed returns falls short. ${ROW}`,
    calculation,
  },
  fallsShortReason: {
    label: "Falls Short (why)",
    means: `Why that year falls short, as the table's hover writes it. ${ROW}`,
    calculation,
  },
  success: {
    label: "Success",
    means: `% of the comparison's own Simulation runs where every retirement year is funded through the end of the projection. ${ROW}`,
    calculation,
  },
  stability: {
    label: "Stab. (Budget)",
    means: `% of the comparison's own Simulation runs where the spending each year delivered never drops below the stability floor of the Retirement budget. Measures whether the household's needs are met. ${ROW}`,
    calculation,
  },
  year1Spending: {
    label: "Spend in the first year",
    means: `What the household spends in the first retirement year, Social Security included (the table's first spending column). ${ROW}`,
    calculation,
  },
  avgSpending: {
    label: "Spend avg",
    means: `What the household spends on average a year in retirement, Social Security included; each year is put in the figure's dollars before averaging. ${ROW}`,
    calculation,
  },
  year1Withdrawal: {
    label: "First-year withdrawal",
    means: `Withdrawn from your investments in the first retirement year (the table's first withdrawal column). A strategy with Social Security on top withdraws more than one it comes out of. ${ROW}`,
    calculation,
  },
  avgWithdrawal: {
    label: "Avg/yr",
    means: `Withdrawn from your investments on average a year in retirement; each year is put in the figure's dollars before averaging. ${ROW}`,
    calculation,
  },
  minWithdrawal: {
    label: "Min/yr",
    means: `The smallest yearly withdrawal from your investments in retirement. ${ROW}`,
    calculation,
  },
  maxWithdrawal: {
    label: "Max/yr",
    means: `The largest yearly withdrawal from your investments in retirement. ${ROW}`,
    calculation,
  },
  legacy: {
    label: "Legacy",
    means: `The Retirement balance left at the end of the plan. ${ROW}`,
    calculation,
  },
} satisfies Record<string, Meaning>;
