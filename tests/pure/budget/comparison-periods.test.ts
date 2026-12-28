/**
 * The Year-over-Year Comparison's periods: whole months this year against the same months a
 * year before, each month to its own last day (a leap February included).
 */
import { describe, it, expect } from "vitest";
import { comparisonPeriods } from "@/lib/pure/budget/comparison-periods";
import { comparisonPeriodLabel } from "@/lib/config/display-labels/expenses-comparison";

describe("comparisonPeriods", () => {
  it("compares this month with the same month a year before, each to its last day", () => {
    const p = comparisonPeriods("month", "2028-02-10");
    expect(p.current).toEqual({ start: "2028-02-01", end: "2028-02-29" });
    expect(p.prior).toEqual({ start: "2027-02-01", end: "2027-02-28" });
    expect(comparisonPeriodLabel(p)).toBe("02/2028");
  });

  it("compares this quarter's three months", () => {
    const p = comparisonPeriods("quarter", "2026-08-31");
    expect(p.current).toEqual({ start: "2026-07-01", end: "2026-09-30" });
    expect(p.prior).toEqual({ start: "2025-07-01", end: "2025-09-30" });
    expect(comparisonPeriodLabel(p)).toBe("Q3 2026");
  });

  it("compares 1 January through this month's end", () => {
    const p = comparisonPeriods("ytd", "2026-12-24");
    expect(p.current).toEqual({ start: "2026-01-01", end: "2026-12-31" });
    expect(p.prior).toEqual({ start: "2025-01-01", end: "2025-12-31" });
    expect(comparisonPeriodLabel(p)).toBe("YTD 2026");
  });
});
