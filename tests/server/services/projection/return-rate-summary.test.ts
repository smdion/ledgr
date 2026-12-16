/**
 * `returnRateSummary`: the growth rates around retirement and the accumulation average. The
 * average weights each working year by the rate in effect at that age, as the relocation analysis
 * reads it. With no rate before retirement the average is missing, never a made-up rate.
 */
import "../../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { returnRateSummary } from "@/server/services/projection/projection-metadata";

const rates = (...rows: [number, number][]) =>
  rows.map(([age, rate]) => ({ label: `Age ${age}`, rate }));

describe("returnRateSummary", () => {
  it("averages the rate in effect in each working year", () => {
    // 40–49 at 8% (10 years), 50–64 at 6% (15 years): 1.7 / 25 = 6.8%, not the rows' 7%.
    const s = returnRateSummary(
      rates([40, 0.08], [50, 0.06], [70, 0.04]),
      40,
      65,
    );
    expect(s.avgAccumulation).toBeCloseTo(0.068, 10);
    expect(s.retirementRate).toBe(0.06);
    expect(s.postRetirementRate).toBe(0.06);
  });

  it("leaves out the retirement age's rate, which grows nothing", () => {
    const s = returnRateSummary(rates([40, 0.08], [65, 0.02]), 40, 65);
    expect(s.avgAccumulation).toBeCloseTo(0.08, 10);
  });

  it("starts at today's age, under the floor row's rate", () => {
    // The floor row at 30 is in effect at 45–49; 50 at 6%.
    const s = returnRateSummary(rates([30, 0.08], [50, 0.06]), 45, 51);
    expect(s.avgAccumulation).toBeCloseTo((5 * 0.08 + 0.06) / 6, 10);
  });

  it("reads today's rate alone once retired", () => {
    const s = returnRateSummary(rates([60, 0.06], [70, 0.04]), 72, 65);
    expect(s.avgAccumulation).toBe(0.04);
  });

  it("has no average with no rate before retirement, or no rate at all", () => {
    expect(
      returnRateSummary(rates([70, 0.05]), 40, 65).avgAccumulation,
    ).toBeNull();
    expect(returnRateSummary([], 40, 65)).toMatchObject({
      avgAccumulation: null,
      currentRate: null,
      retirementRate: null,
    });
  });
});
