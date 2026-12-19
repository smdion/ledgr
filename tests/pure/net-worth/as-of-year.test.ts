/** The year-end row read as today's (lib/pure/net-worth/as-of-year.ts), on invented rows. */
import { describe, expect, it } from "vitest";
import {
  asOfYearRow,
  balancesAsOf,
  openPastYears,
} from "@/lib/pure/net-worth/as-of-year";

describe("openPastYears", () => {
  it("lists past years with Performance accounts and no year-end row, latest first", () => {
    expect(
      openPastYears([2023, 2024, 2025, 2025, 2026], [{ year: 2023 }], 2026),
    ).toEqual([2025, 2024]);
  });

  it("is empty once each past year has its row", () => {
    expect(openPastYears([2025, 2026], [{ year: 2025 }], 2026)).toEqual([]);
  });
});

describe("balancesAsOf", () => {
  const first = { yearEndDate: "2023-12-31" };
  const second = { yearEndDate: "2024-12-31" };
  const at = (date: string) =>
    balancesAsOf([second, first], date, "2026-03-07");

  it("reads the last year-end on or before a past date, in any row order", () => {
    expect(at("2024-12-30")).toEqual({
      from: "yearEnd",
      year: 2023,
      row: first,
    });
    expect(at("2024-12-31")).toEqual({
      from: "yearEnd",
      year: 2024,
      row: second,
    });
  });

  it("reads the last recorded year-end when a later year has none", () => {
    expect(at("2026-03-06")).toEqual({
      from: "yearEnd",
      year: 2024,
      row: second,
    });
  });

  it("reads today's balances from today on", () => {
    expect(at("2026-03-07")).toEqual({ from: "today" });
    expect(at("2027-01-01")).toEqual({ from: "today" });
  });

  it("is null before the first year-end", () => {
    expect(at("2023-12-30")).toBeNull();
  });
});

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
