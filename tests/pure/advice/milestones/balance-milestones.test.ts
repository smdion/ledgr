/** The balance milestones: net worth is at market, and liquid money is investments with cash. */
import { describe, expect, it } from "vitest";
import {
  BALANCE_MILESTONES,
  yearEndMoney,
} from "@/lib/pure/advice/milestones/balance-milestones";

const reached = (row: Parameters<typeof yearEndMoney>[0]) =>
  Object.entries(BALANCE_MILESTONES)
    .filter(([, m]) => m.history(yearEndMoney(row)) >= m.target)
    .map(([id]) => id);

describe("BALANCE_MILESTONES", () => {
  it("counts cash with the investments, and not the home", () => {
    const home = { netWorthMarket: 1_000_000, portfolioTotal: 80_000 };
    expect(reached({ ...home, cash: 19_999.99 })).toEqual(["zero", "twoComma"]);
    expect(reached({ ...home, cash: 20_000 })).toEqual([
      "zero",
      "first100k",
      "twoComma",
    ]);
  });

  it("reaches zero at $0, whatever is invested against a debt", () => {
    const invested = { portfolioTotal: 1_000_000, cash: 0 };
    expect(reached({ ...invested, netWorthMarket: -0.01 })).toEqual([
      "first100k",
      "liquidMillionaire",
    ]);
    expect(reached({ ...invested, netWorthMarket: 0 })).toContain("zero");
  });
});
