/** A weighted budget's year, worked by hand. */
import { describe, expect, it } from "vitest";
import { weightedYear } from "@/lib/pure/budget/weighted-year";

describe("weightedYear", () => {
  it("adds each column's monthly value times its months", () => {
    // 4,000 × 8 + 5,500 × 4 = 32,000 + 22,000
    expect(weightedYear([4_000, 5_500], [8, 4])).toBe(54_000);
  });

  it("keeps a negative month: what one column overspends comes off the year", () => {
    // 500 × 9 − 200 × 3
    expect(weightedYear([500, -200], [9, 3])).toBe(3_900);
  });

  it("a column with no value, or past the month list, adds nothing", () => {
    expect(weightedYear([null, 1_000], [6, 6])).toBe(6_000);
    expect(weightedYear([1_000], [6, 6])).toBe(6_000);
    expect(weightedYear([1_000, 9_999], [12])).toBe(12_000);
  });

  it("is not rounded: the caller rounds", () => {
    expect(weightedYear([0.005], [1])).toBe(0.005);
  });
});
