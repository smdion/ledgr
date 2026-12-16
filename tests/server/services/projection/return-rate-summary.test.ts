/**
 * `returnRateSummary`: the growth rates around retirement and the accumulation average. With no
 * rate before retirement the average is missing, never a made-up rate.
 */
import "../../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { returnRateSummary } from "@/server/services/projection/projection-metadata";

const rates = (...rows: [number, number][]) =>
  rows.map(([age, rate]) => ({ label: `Age ${age}`, rate }));

describe("returnRateSummary", () => {
  it("averages the schedule's rows up to retirement", () => {
    const s = returnRateSummary(rates([40, 0.08], [50, 0.06], [70, 0.04]), 65);
    expect(s.avgAccumulation).toBeCloseTo(0.07, 10);
    expect(s.retirementRate).toBe(0.06);
    expect(s.postRetirementRate).toBe(0.06);
  });

  it("has no average with no rate before retirement, or no rate at all", () => {
    expect(returnRateSummary(rates([70, 0.05]), 65).avgAccumulation).toBeNull();
    expect(returnRateSummary([], 65)).toMatchObject({
      avgAccumulation: null,
      currentRate: null,
      retirementRate: null,
    });
  });
});
