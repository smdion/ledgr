/** The wealth formula's expected net worth and a year's contribution rate, worked by hand. */
import { describe, expect, it } from "vitest";
import {
  contributionRate,
  contributionRates,
} from "@/lib/pure/net-worth/contribution-rate";
import { expectedNetWorth } from "@/lib/pure/net-worth/expected-net-worth";

describe("expectedNetWorth", () => {
  it("from 40 on: a tenth of age × income", () => {
    // 50 × 120,000 ÷ 10
    expect(expectedNetWorth(50, 120_000)).toBe(600_000);
    expect(expectedNetWorth(40, 120_000)).toBe(480_000);
  });

  it("under 40: each year left until 40 adds one to the 10", () => {
    // 30 × 100,000 ÷ (10 + 10)
    expect(expectedNetWorth(30, 100_000)).toBe(150_000);
  });

  it("no income, or none known, has nothing to measure against", () => {
    expect(expectedNetWorth(50, 0)).toBeNull();
    expect(expectedNetWorth(50, null)).toBeNull();
  });
});

describe("contributionRate", () => {
  const halfYear = { paySoFar: 50_000 };

  it("contributions over the pay of the same period", () => {
    // 10,000 ÷ 50,000
    expect(contributionRate(halfYear, 10_000)).toBe(0.2);
  });

  it("an unknown pay has no rate, even with no contributions", () => {
    const unknown = { paySoFar: null };
    expect(contributionRate(unknown, 10_000)).toBeNull();
    expect(contributionRate(unknown, undefined)).toBeNull();
  });

  it("no contributions is 0", () => {
    expect(contributionRate(halfYear, undefined)).toBe(0);
    expect(contributionRate(halfYear, null)).toBe(0);
    expect(contributionRate({ paySoFar: 0 }, undefined)).toBe(0);
  });

  it("contributions before any pay (no check paid yet) have no rate", () => {
    expect(contributionRate({ paySoFar: 0 }, 5_000)).toBeNull();
  });
});

describe("contributionRates", () => {
  const none = {
    endingBalance: 0,
    employerMatch: 0,
    gainLoss: 0,
    distributions: 0,
    employerMatchDiscount: 0,
  };
  const recorded = {
    paySoFar: 50_000,
    perfContributions: 5_000,
    performanceByCategory: {
      "401k/IRA": { ...none, contributions: 4_000 },
      Brokerage: { ...none, contributions: 1_000 },
    },
  };
  const soFar = [
    { accountType: "401k", money: 6_000, estimated: 2_000 },
    { accountType: "hsa", money: 500, estimated: 0 },
    { accountType: "brokerage", money: 1_000, estimated: 0 },
  ] as const;

  it("a finished year counts its record, never this year's money", () => {
    expect(contributionRates({ ...recorded, isCurrent: false }, soFar)).toEqual(
      {
        retirement: { rate: 0.08, isEstimated: false },
        brokerage: { rate: 0.02, isEstimated: false },
        portfolio: { rate: 0.1, isEstimated: false },
      },
    );
  });

  it("the year in progress counts the money so far, and says where some is planned", () => {
    expect(contributionRates({ ...recorded, isCurrent: true }, soFar)).toEqual({
      retirement: { rate: 0.12, isEstimated: true },
      brokerage: { rate: 0.02, isEstimated: false },
      portfolio: { rate: 0.15, isEstimated: true },
    });
  });
});
