/**
 * `returnRateSummary`: the growth rates around retirement and the accumulation average. The
 * average weights each working year by the rate in effect at that age, as the relocation analysis
 * reads it. With no rate before retirement the average is missing, never a made-up rate.
 */
import "../../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { returnRateSummary } from "@/server/services/projection/projection-metadata";
import { retirementRatesText } from "@/lib/config/display-labels/growth-choice";

/** The summary of a plan's rates by age, today's age, its retirement age and its last age. */
const summaryOf = (
  rows: [number, number][],
  age: number,
  planWithdrawalsStartAge: number,
  planEndAge = 92,
) =>
  returnRateSummary({
    relevantReturnRates: rows.map(([a, rate]) => ({ label: `Age ${a}`, rate })),
    age,
    planWithdrawalsStartAge,
    planEndAge,
  });

describe("returnRateSummary", () => {
  it("averages the rate in effect in each working year", () => {
    // 40–49 at 8% (10 years), 50–64 at 6% (15 years): 1.7 / 25 = 6.8%, not the rows' 7%.
    const s = summaryOf(
      [
        [40, 0.08],
        [50, 0.06],
        [70, 0.04],
      ],
      40,
      65,
    );
    expect(s.avgAccumulation).toBeCloseTo(0.068, 10);
    expect(s.retirementRate).toBe(0.06);
    expect(s.postRetirementRates).toEqual([
      { fromAge: 66, toAge: 69, rate: 0.06 },
      { fromAge: 70, toAge: 92, rate: 0.04 },
    ]);
  });

  it("leaves out the retirement age's rate, which grows nothing", () => {
    const s = summaryOf(
      [
        [40, 0.08],
        [65, 0.02],
      ],
      40,
      65,
    );
    expect(s.avgAccumulation).toBeCloseTo(0.08, 10);
  });

  it("starts at today's age, under the floor row's rate", () => {
    // The floor row at 30 is in effect at 45–49; 50 at 6%.
    const s = summaryOf(
      [
        [30, 0.08],
        [50, 0.06],
      ],
      45,
      51,
    );
    expect(s.avgAccumulation).toBeCloseTo((5 * 0.08 + 0.06) / 6, 10);
  });

  it("reads today's rate alone once retired", () => {
    const s = summaryOf(
      [
        [60, 0.06],
        [70, 0.04],
      ],
      72,
      65,
    );
    expect(s.avgAccumulation).toBe(0.04);
  });

  it("has no average with no rate before retirement, or no rate at all", () => {
    expect(summaryOf([[70, 0.05]], 40, 65).avgAccumulation).toBeNull();
    expect(summaryOf([], 40, 65)).toMatchObject({
      avgAccumulation: null,
      currentRate: null,
      retirementRate: null,
      postRetirementRates: [],
    });
  });
});

describe("the rates in retirement, in words", () => {
  const words = (...plan: Parameters<typeof summaryOf>) =>
    retirementRatesText(summaryOf(...plan).postRetirementRates);

  it("Money Guy, 40 and retiring at 60: both rates, and the age it changes", () => {
    const moneyGuy: [number, number][] = [
      [40, 0.083],
      [65, 0.0564],
    ];
    expect(words(moneyGuy, 40, 60)).toBe("8.3%, then 5.6% from 65");
    // Retiring at 65, the second rate holds for every year of it.
    expect(words(moneyGuy, 40, 65)).toBe("5.6%");
  });

  it("a mix that changes with age: the first and last, with their ages", () => {
    const mix: [number, number][] = [
      [40, 0.08],
      [61, 0.074],
      [62, 0.073],
      [63, 0.072],
      // Too small a change to show: 7.2% is reached at 63.
      [64, 0.07196],
    ];
    expect(words(mix, 40, 60)).toBe("7.4% at 61, 7.2% by 63");
  });

  it("one rate: that rate", () => {
    expect(words([[0, 0.07]], 40, 60)).toBe("7.0%");
  });

  it("already retired: from today, never a year that has passed", () => {
    expect(
      words(
        [
          [62, 0.06],
          [65, 0.0564],
        ],
        62,
        58,
      ),
    ).toBe("6.0%, then 5.6% from 65");
    // The rates start at today's age, so none was in effect at 59.
    expect(words([[70, 0.0564]], 70, 58)).toBe("5.6%");
  });

  it("no rate: nothing to say", () => {
    expect(words([], 40, 60)).toBeNull();
  });
});
