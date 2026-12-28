/** The milestones a year end's own balances reach: which balance each reads, and its target. */
import { FIRST_100K, ONE_MILLION } from "@/lib/config/milestones";
import type { BuiltInMilestoneId } from "@/lib/config/milestone-definitions";
import type { MilestoneYear } from "./milestones.types";

type YearEndMoney = Pick<MilestoneYear, "netWorth" | "liquid">;

/** A year-end row's market net worth, and its investments with cash. */
export const yearEndMoney = (row: {
  netWorthMarket: number;
  portfolioTotal: number;
  cash: number;
}): YearEndMoney => ({
  netWorth: row.netWorthMarket,
  liquid: row.portfolioTotal + row.cash,
});

const netWorth = (y: YearEndMoney) => y.netWorth;
const liquid = (y: YearEndMoney) => y.liquid;

export const BALANCE_MILESTONES = {
  zero: { target: 0, history: netWorth },
  first100k: { target: FIRST_100K, history: liquid },
  twoComma: { target: ONE_MILLION, history: netWorth },
  liquidMillionaire: { target: ONE_MILLION, history: liquid },
} satisfies Partial<
  Record<
    BuiltInMilestoneId,
    { target: number; history: (y: YearEndMoney) => number }
  >
>;
