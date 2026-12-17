/** The year-end row read as today's (lib/pure/net-worth/as-of-year.ts), on invented rows. */
import { describe, expect, it } from "vitest";
import { asOfYearRow } from "@/lib/pure/net-worth/as-of-year";

describe("asOfYearRow", () => {
  it("picks the live row", () => {
    const rows = [
      { year: 2024, isCurrent: false },
      { year: 2025, isCurrent: true },
    ];
    expect(asOfYearRow(rows)).toBe(rows[1]);
  });

  it("picks the latest row when no row is live", () => {
    const rows = [
      { year: 2023, isCurrent: false },
      { year: 2024, isCurrent: false },
    ];
    expect(asOfYearRow(rows)).toBe(rows[1]);
  });

  it("is null with no rows", () => {
    expect(asOfYearRow([])).toBeNull();
  });
});
