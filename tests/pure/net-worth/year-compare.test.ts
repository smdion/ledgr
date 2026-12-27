/** Which two years a comparison reads, and a row's change. Hand-worked, invented figures. */
import { describe, expect, it } from "vitest";
import {
  compareMoney,
  yearsToCompare,
  type CompareYear,
} from "@/lib/pure/net-worth/year-compare";

const closed = (year: number): CompareYear => ({ year, state: "closed" });
const soFar = (year: number): CompareYear => ({ year, state: "soFar" });
const none = (year: number): CompareYear => ({ year, state: "noRecord" });

describe("yearsToCompare", () => {
  it("compares the latest closed year with the closed one before it, not the year in progress", () => {
    expect(
      yearsToCompare([soFar(2026), closed(2024), closed(2025), closed(2023)]),
    ).toEqual({ earlier: closed(2024), later: closed(2025) });
  });

  it("skips a gap to the closed year before it", () => {
    expect(yearsToCompare([closed(2025), closed(2022)])).toEqual({
      earlier: closed(2022),
      later: closed(2025),
    });
  });

  it("doesn't count a year that is over but not closed as closed", () => {
    const over: CompareYear = { year: 2025, state: "notClosed" };
    expect(
      yearsToCompare([soFar(2026), over, closed(2024), closed(2023)]),
    ).toEqual({ earlier: closed(2023), later: closed(2024) });
  });

  it("takes the latest two years while fewer than two are closed", () => {
    expect(yearsToCompare([closed(2025), soFar(2026)])).toEqual({
      earlier: closed(2025),
      later: soFar(2026),
    });
  });

  it("sets a lone year against the year before, which has no record", () => {
    expect(yearsToCompare([soFar(2026)])).toEqual({
      earlier: none(2025),
      later: soFar(2026),
    });
  });

  it("has no pair when nothing is recorded", () => {
    expect(yearsToCompare([])).toBeNull();
  });

  it("puts the picked years in time order, in either order, and marks one with no record", () => {
    const years = [soFar(2026), closed(2025), closed(2024)];
    const pair = { earlier: closed(2024), later: soFar(2026) };
    expect(yearsToCompare(years, { yearA: 2026, yearB: 2024 })).toEqual(pair);
    expect(yearsToCompare(years, { yearA: 2024, yearB: 2026 })).toEqual(pair);
    expect(yearsToCompare(years, { yearA: 2025, yearB: 2019 })).toEqual({
      earlier: none(2019),
      later: closed(2025),
    });
  });
});

describe("compareMoney", () => {
  const row = (earlier: number | null, later: number | null) =>
    compareMoney("netWorth", "Net worth", { earlier, later });

  it("gives the change and its share of the earlier year's size", () => {
    // 250,000 - 200,000 = 50,000, a quarter of 200,000.
    expect(row(200_000, 250_000)).toEqual({
      name: "netWorth",
      label: "Net worth",
      earlier: 200_000,
      later: 250_000,
      change: 50_000,
      changePercent: 0.25,
    });
    // From -40,000 to -10,000 is up 30,000: 75% of 40,000.
    expect(row(-40_000, -10_000)).toMatchObject({
      change: 30_000,
      changePercent: 0.75,
    });
  });

  it("has a change but no percent from $0", () => {
    expect(row(0, 5_000)).toMatchObject({ change: 5_000, changePercent: null });
  });

  it("has no change when either year has no record, never one from $0", () => {
    const noChange = { change: null, changePercent: null };
    expect(row(null, 5_000)).toMatchObject({ earlier: null, ...noChange });
    expect(row(5_000, null)).toMatchObject({ later: null, ...noChange });
  });
});
