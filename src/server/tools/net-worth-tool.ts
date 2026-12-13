/** The chat's net worth tool: net worth by year end. */
import { z } from "zod/v4";
import { YEAR_LEGEND } from "@/server/readings/meanings/net-worth";
import { table } from "./figures";
import { defineTool } from "./registry";

export const netWorthHistory = defineTool({
  name: "net_worth_history",
  description:
    "Call this for net worth and how it changed: each year end's net worth, assets, liabilities, all accounts, cash, home and mortgage, gross income and taxes paid; the current year as of its latest snapshot. Each figure carries its meaning in the table's `legend`.",
  input: z.strictObject({}),
  procedure: "netWorth.listHistory",
  args: () => ({}),
  shape: (out) => ({
    dollars:
      "Nominal: each year in its own dollars, not adjusted for inflation.",
    years: table(
      YEAR_LEGEND,
      out.years.map((y) => ({
        year: y.year,
        isCurrentYear: y.isCurrent,
        ...(y.isCurrent ? { snapshotDate: y.snapshotDate } : {}),
        netWorth: y.netWorth,
        netWorthChange: y.change,
        netWorthChangePercent: y.changePercent,
        netWorthChangeToLatest: y.changeToLatest,
        totalAssets: y.totalAssets,
        totalLiabilities: y.totalLiabilities,
        allAccounts: y.portfolioTotal,
        cash: y.cash,
        homeValue: y.houseValue,
        mortgageBalance: y.mortgageBalance,
        otherAssets: y.otherAssets,
        otherLiabilities: y.otherLiabilities,
        grossIncome: y.grossIncome,
        taxesPaid: y.taxesPaid,
      })),
    ),
  }),
});
