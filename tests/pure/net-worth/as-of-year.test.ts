/** The year-end row read as today's (lib/pure/net-worth/as-of-year.ts), on invented rows. */
import { describe, expect, it } from "vitest";
import { asOfYearRow } from "@/lib/pure/net-worth/as-of-year";

describe("asOfYearRow", () => {
  it("picks the live row", () => {
    const rows = [
      { year: 2024, isCurrent: false },
      { year: 2025, isCurrent: true },
    ];
    expect(asOfYearRow(rows, 2025)).toBe(rows[1]);
  });

  it("picks the as-of year's row when that year is finalized", () => {
    const rows = [
      { year: 2024, isCurrent: false },
      { year: 2025, isCurrent: false },
      { year: 2026, isCurrent: false },
    ];
    expect(asOfYearRow(rows, 2025)).toBe(rows[1]);
  });

  // No portfolio snapshot yet: no live row, and an earlier year is not today.
  it("is null when only earlier years have rows", () => {
    const rows = [
      { year: 2023, isCurrent: false },
      { year: 2024, isCurrent: false },
    ];
    expect(asOfYearRow(rows, 2025)).toBeNull();
  });

  it("is null with no rows", () => {
    expect(asOfYearRow([], 2025)).toBeNull();
  });
});
