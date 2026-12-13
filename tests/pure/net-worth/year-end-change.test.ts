/** Each year's net worth change is worked out once: from the year before, as a
 *  fraction of it, and to the latest year, all to the cent. */
import { describe, it, expect } from "vitest";
import {
  netWorthChangeBetween,
  withNetWorthChanges,
} from "@/lib/pure/net-worth/year-end-change";

describe("withNetWorthChanges", () => {
  it("gives each year its change from the year before and to the latest year", () => {
    const years = withNetWorthChanges([
      { year: 2026, netWorth: 300_000.25 },
      { year: 2024, netWorth: 200_000 },
      { year: 2025, netWorth: 250_000.5 },
    ]);
    expect(years.map((y) => y.year)).toEqual([2026, 2024, 2025]);
    expect(years[1]).toMatchObject({
      change: null,
      changePercent: null,
      changeToLatest: 100_000.25,
    });
    expect(years[2]).toMatchObject({
      change: 50_000.5,
      changePercent: 50_000.5 / 200_000,
      changeToLatest: 49_999.75,
    });
    expect(years[0]).toMatchObject({ change: 49_999.75, changeToLatest: 0 });
  });

  it("rounds a change to the cent, so it equals the shown figures' difference", () => {
    const [, later] = withNetWorthChanges([
      { year: 2024, netWorth: 0.1 },
      { year: 2025, netWorth: 0.3 },
    ]);
    expect(later?.change).toBe(0.2);
  });

  it("has no percent after a year at $0, and none for an empty history", () => {
    const [, later] = withNetWorthChanges([
      { year: 2024, netWorth: 0 },
      { year: 2025, netWorth: 5_000 },
    ]);
    expect(later).toMatchObject({ change: 5_000, changePercent: null });
    expect(withNetWorthChanges([])).toEqual([]);
  });
});

describe("netWorthChangeBetween", () => {
  it("is the cent-rounded change to a chosen year, as a percent of the earlier", () => {
    expect(netWorthChangeBetween(0.1, 0.3)).toEqual({
      change: 0.2,
      changePercent: 0.2 / 0.1,
    });
    expect(netWorthChangeBetween(0, 5_000)).toEqual({
      change: 5_000,
      changePercent: null,
    });
    expect(netWorthChangeBetween(-1_000, -500).changePercent).toBe(0.5);
  });
});
