/** What moved net worth in a year. Hand-worked, invented figures. */
import { describe, expect, it } from "vitest";
import { yearDrivers } from "@/lib/pure/net-worth/year-drivers";

const BEFORE = {
  netWorth: 200_000,
  houseValue: 300_000,
  mortgageBalance: 250_000,
  otherLiabilities: 10_000,
};
const YEAR = {
  netWorth: 260_000.55,
  houseValue: 320_000,
  mortgageBalance: 244_000.25,
  otherLiabilities: 12_000,
  perfContributions: 20_000,
  perfGainLoss: 9_000.1,
};

describe("yearDrivers", () => {
  it("splits the change into parts that add up to it", () => {
    // Debt 260,000 to 256,000.25; the rest is 60,000.55 - 20,000 - 9,000.10 - 3,999.75 - 20,000.
    expect(yearDrivers(YEAR, BEFORE)).toEqual({
      yearChange: 60_000.55,
      saved: 20_000,
      gains: 9_000.1,
      debtPaidDown: 3_999.75,
      homeValueChange: 20_000,
      everythingElse: 7_000.7,
    });
  });

  it("puts saving and gains the year has no record of in the rest", () => {
    const year = { ...YEAR, perfContributions: null, perfGainLoss: null };
    expect(yearDrivers(year, BEFORE)).toMatchObject({
      saved: null,
      gains: null,
      everythingElse: 36_000.8,
    });
  });

  it("is negative where debt grew and the home lost value", () => {
    const year = { ...YEAR, houseValue: 290_000, otherLiabilities: 40_000 };
    expect(yearDrivers(year, BEFORE)).toMatchObject({
      debtPaidDown: -24_000.25,
      homeValueChange: -10_000,
    });
  });

  it("has no change with no record of the year before, and keeps the year's own flows", () => {
    expect(yearDrivers(YEAR, null)).toEqual({
      yearChange: null,
      saved: 20_000,
      gains: 9_000.1,
      debtPaidDown: null,
      homeValueChange: null,
      everythingElse: null,
    });
  });
});
