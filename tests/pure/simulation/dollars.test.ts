/**
 * Today's dollars at the plan's flat rate: each figure by its own date.
 */
import { describe, it, expect } from "vitest";
import {
  flatDeflator,
  pricesAt,
  runDeflator,
  viewDeflator,
  yearsToFigure,
} from "@/lib/pure/simulation/dollars";
import { clampInflationRate } from "@/lib/pure/simulation/inflation-rate";

/** As of July 1 2026: half of 2026 is left. */
const MIDYEAR = { year: 2026, yearShareLeft: 0.5 };
const plan = (annualInflation: string | number, planStart = MIDYEAR) => ({
  planStart,
  annualInflation,
});

describe("yearsToFigure: the date of a Today's $ figure", () => {
  it("a flow is as many years on as its year", () => {
    expect(yearsToFigure(MIDYEAR, 2026)).toBe(0);
    expect(yearsToFigure(MIDYEAR, 2030)).toBe(4);
  });

  it("a year closes the share of year 0 still ahead later", () => {
    expect(yearsToFigure(MIDYEAR, 2026, "end")).toBe(0.5);
    expect(yearsToFigure(MIDYEAR, 2030, "end")).toBe(4.5);
    const january = { year: 2026, yearShareLeft: 1 };
    expect(yearsToFigure(january, 2029, "end")).toBe(4);
  });

  it("nothing is earlier than today", () => {
    expect(yearsToFigure(MIDYEAR, 2025, "end")).toBe(0);
    expect(yearsToFigure(MIDYEAR, 2020)).toBe(0);
  });
});

describe("runDeflator: Today's $ from the plan's start", () => {
  const deflate = runDeflator(plan("0.03"));

  it("divides a flow by (1 + rate)^years after the plan's year", () => {
    // $10,000 in 2036 at 3%: 10,000 / 1.03^10 = 7,440.94 (hand-worked).
    expect(deflate(10_000, 2036)).toBeCloseTo(7_440.94, 2);
    expect(deflate(5_000, 2026)).toBe(5_000);
    expect(deflate(5_000, 2020)).toBe(5_000);
  });

  it("divides a closing balance by its own date", () => {
    // $1,008,000 on December 31 2026, as of January 1: 1,008,000 / 1.03 = 978,640.78.
    const january = runDeflator(plan(0.03, { year: 2026, yearShareLeft: 1 }));
    expect(january(1_008_000, 2026, "end")).toBeCloseTo(978_640.78, 2);
    // As of July 1, half a year on: 1,000 / 1.03^0.5 = 985.33.
    expect(deflate(1_000, 2026, "end")).toBeCloseTo(985.33, 2);
  });

  it("lowers every year's close by one factor, so balances keep their order", () => {
    const factor = (year: number) =>
      deflate(1_000, year) / deflate(1_000, year, "end");
    expect(factor(2050)).toBeCloseTo(factor(2026), 12);
  });

  it("is the identity at a zero rate, and with no plan", () => {
    expect(runDeflator(plan(0))(1_234.56, 2060, "end")).toBe(1_234.56);
    for (const none of [null, undefined])
      expect(runDeflator(none)(5_000, 2090, "end")).toBe(5_000);
  });
});

describe("viewDeflator: the view's Dollars toggle", () => {
  it("shows today's dollars, or each year's own", () => {
    expect(viewDeflator("real", plan(0.03))(1_030, 2027)).toBeCloseTo(1_000, 9);
    expect(viewDeflator("nominal", plan(0.03))(1_030, 2027, "end")).toBe(1_030);
  });
});

describe("flatDeflator: a year's price index", () => {
  it("is 1 to the base year, then compounds the rate, falling prices too", () => {
    expect(flatDeflator(2026, 0.03).indexOf(2020)).toBe(1);
    expect(flatDeflator(2026, 0.03).indexOf(2026)).toBe(1);
    expect(flatDeflator(2026, 0.03).indexOf(2028)).toBe(1.03 ** 2);
    expect(flatDeflator(2026, -0.02).indexOf(2027)).toBe(0.98);
  });
});

describe("pricesAt: the prices a target meets a figure at", () => {
  it("compounds from today to the figure's date", () => {
    expect(pricesAt(plan("0.21"), 2026)).toBe(1);
    expect(pricesAt(plan("0.21"), 2026, "end")).toBeCloseTo(1.1, 12);
    expect(pricesAt(plan(0.21), 2027, "end")).toBeCloseTo(1.331, 12);
  });
});

describe("clampInflationRate", () => {
  it("holds a rate to -10%..20%, both included, and passes the rest through", () => {
    expect(clampInflationRate(0.25)).toBe(0.2);
    expect(clampInflationRate(-0.11)).toBe(-0.1);
    expect(clampInflationRate(0.2)).toBe(0.2);
    expect(clampInflationRate(-0.1)).toBe(-0.1);
    expect(clampInflationRate(0.031)).toBe(0.031);
  });
});
