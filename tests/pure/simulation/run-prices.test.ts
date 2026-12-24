/** A run's closing prices: each year's balance by the date it closes, on the run's own path. */
import { describe, it, expect } from "vitest";
import { buildInflationPath } from "@/lib/pure/engine/inflation-path";
import {
  closingPriceLevels,
  inputDeflator,
} from "@/lib/pure/simulation/run-prices";

const path = (shocks?: number[]) =>
  buildInflationPath({
    inflationRate: 0.03,
    postRetirementRaise: undefined,
    baseYear: 2026,
    shocks,
  }).growth;

describe("closingPriceLevels", () => {
  it("as of January 1, a year closes at the next year's prices", () => {
    const closing = closingPriceLevels(path(), {
      asOfDate: new Date(2026, 0, 1),
    });
    expect(closing(0)).toBeCloseTo(1.03, 12);
    expect(closing(9)).toBeCloseTo(1.03 ** 10, 12);
  });

  it("as of July 1, year 0 closes half a year on, and each later year a year after that", () => {
    const closing = closingPriceLevels(path(), {
      asOfDate: new Date(2026, 6, 1),
    });
    expect(closing(0)).toBeCloseTo(1.03 ** 0.5, 12);
    expect(closing(4)).toBeCloseTo(1.03 ** 4.5, 12);
  });

  it("in late December nothing is left of year 0: it closes at today's prices", () => {
    const closing = closingPriceLevels(path(), {
      asOfDate: new Date(2026, 11, 20),
    });
    expect(closing(0)).toBe(1);
    expect(closing(1)).toBeCloseTo(1.03, 12);
  });

  it("follows a trial's own inflation between whole years, and the plan's past its last draw", () => {
    // Drawn inflation 5% in year 1 and 1% in year 2; year 3 has no draw, so 3%.
    const closing = closingPriceLevels(path([0, 0.02, -0.02]), {
      asOfDate: new Date(2026, 6, 1),
    });
    expect(closing(0)).toBeCloseTo(1.05 ** 0.5, 12);
    expect(closing(1)).toBeCloseTo(1.05 * 1.01 ** 0.5, 12);
    expect(closing(2)).toBeCloseTo(1.05 * 1.01 * 1.03 ** 0.5, 12);
  });

  it("multiplies every trial's last close by one factor, so their order in today's dollars can't turn on it", () => {
    const asOf = { asOfDate: new Date(2026, 6, 1) };
    const extra = (shocks: number[]) =>
      closingPriceLevels(path(shocks), asOf)(2) / path(shocks)(2);
    expect(extra([0, 0.04, 0.02])).toBeCloseTo(extra([0, -0.05, -0.01]), 12);
  });
});

describe("inputDeflator", () => {
  it("reads the input's as-of date and rate: a flow at its year, a balance at its close", () => {
    const deflate = inputDeflator({
      asOfDate: new Date(2026, 6, 1),
      inflationRate: 0.03,
    });
    expect(deflate(1_000, 2028)).toBeCloseTo(1_000 / 1.03 ** 2, 9);
    expect(deflate(1_000, 2028, "end")).toBeCloseTo(1_000 / 1.03 ** 2.5, 9);
  });
});
