/**
 * The nest egg reading picks the figures the Retirement hero and the Dashboard's Retirement card
 * showed with their own math: the engine's retirement money at the retirement age (today's once
 * retired), deflated at the plan's held inflation; the Simulation's band at that age, today's
 * from its own per-trial deflation; and the end balance in retirement accounts only.
 */
/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal engine rows without every unrelated field */
import { describe, it, expect } from "vitest";
import {
  fixedNestEggAtRetirement,
  nestEggReadingOf,
  type NestEggBaseline,
  type NestEggPeek,
} from "@/lib/pure/retirement/nest-egg-reading";

const PEOPLE = [{ name: "Alex", birthYear: 1986 }];

/** A row whose Retirement 401k holds `retirement` and Portfolio brokerage `portfolio`. */
const row = (age: number, retirement: number, portfolio = 0) => ({
  age,
  year: 2026 + age - 40,
  phase: "decumulation",
  retirementBalance: retirement,
  individualAccountBalances: [],
  slots: [],
  sliceTotals: [
    {
      category: "401k",
      taxType: "preTax",
      parentCategory: "Retirement",
      balance: retirement,
      contribution: 0,
      employerMatch: 0,
      growth: 0,
      withdrawal: 0,
    },
    {
      category: "brokerage",
      taxType: "afterTax",
      parentCategory: "Portfolio",
      balance: portfolio,
      costBasis: 0,
      contribution: 0,
      employerMatch: 0,
      growth: 0,
      withdrawal: 0,
    },
  ],
  balanceByTaxType: {
    preTax: retirement,
    taxFree: 0,
    hsa: 0,
    afterTax: portfolio,
  },
});

const baseline = (
  rows: ReturnType<typeof row>[],
  retirementAge = 65,
  annualInflation: string | number = "0.03",
) =>
  ({
    result: { projectionByYear: rows },
    settings: { retirementAge, annualInflation },
    perPersonSettings: PEOPLE,
  }) as unknown as NestEggBaseline;

const band = (age: number, p50: number) => ({
  age,
  year: 2026 + age - 40,
  p5: 0,
  p10: 0,
  p25: p50 / 2,
  p50,
  p75: p50 * 2,
  p90: 0,
  p95: 0,
});
const noRun: NestEggPeek = { result: null, computedAt: null };
const ranAt = "2026-12-13T11:48:00.000Z";
/** A run whose nominal bands are twice its today's. */
const run = (ages: number[]) =>
  ({
    result: {
      percentileBands: ages.map((age) => band(age, 2_000_000)),
      today: { percentileBands: ages.map((age) => band(age, 1_000_000)) },
    },
    computedAt: ranAt,
  }) as unknown as NestEggPeek;

const ROWS = [
  row(40, 100_000),
  row(65, 500_000, 80_000),
  row(90, 200_000, 40_000),
];

describe("nestEggReadingOf", () => {
  it("without a run: the engine's retirement money at the retirement age, in both dollars", () => {
    const reading = nestEggReadingOf(baseline(ROWS), noRun);
    expect(reading.leads).toBe("baseline");
    expect(reading.simulated).toEqual({ absent: "notRun" });
    expect(reading.atRetirement).toMatchObject({
      age: 65,
      year: 2051,
      simulated: null,
      baseline: { nominal: 500_000, today: 500_000 / 1.03 ** 25 },
    });
    expect(reading.atRetirement?.when.ages).toEqual([
      { person: "Alex", age: 65 },
    ]);
  });

  it("deflates at the plan's inflation as held: a falling price level counts, and a rate past 20% is held at 20%", () => {
    for (const [stored, rate] of [
      ["-0.02", -0.02],
      ["0.3", 0.2],
    ] as const) {
      const reading = nestEggReadingOf(baseline(ROWS, 65, stored), noRun);
      expect(reading.atRetirement?.baseline?.today).toBeCloseTo(
        500_000 / (1 + rate) ** 25,
        6,
      );
    }
  });

  it("with a run: the band at the age leads, today's from the Simulation itself, nominal its own", () => {
    const reading = nestEggReadingOf(baseline(ROWS), run([65, 90]));
    expect(reading.leads).toBe("simulated");
    expect(reading.simulated).toEqual({ ranAt });
    expect(reading.atRetirement?.simulated).toEqual({
      today: { median: 1_000_000, low: 500_000, high: 2_000_000 },
      nominal: { median: 2_000_000, low: 1_000_000, high: 4_000_000 },
    });
  });

  it("a run with no band at the age leaves the fixed-return figure to lead", () => {
    const reading = nestEggReadingOf(baseline(ROWS), run([90]));
    expect(reading.leads).toBe("baseline");
    expect(reading.atRetirement?.simulated).toBeNull();
    expect(reading.atEnd?.simulated?.today.median).toBe(1_000_000);
  });

  it("already retired: today's money at today's age, in today's dollars as they stand", () => {
    const reading = nestEggReadingOf(baseline(ROWS, 35), noRun);
    expect(reading.baseline).toEqual({ alreadyRetired: true });
    expect(reading.atRetirement).toMatchObject({
      age: 40,
      year: 2026,
      baseline: { nominal: 100_000, today: 100_000 },
    });
  });

  it("the end balance counts retirement accounts only, at the last year", () => {
    const reading = nestEggReadingOf(baseline(ROWS), noRun);
    expect(reading.atEnd).toMatchObject({
      age: 90,
      year: 2076,
      baseline: { nominal: 200_000 },
    });
  });

  it("no row at the retirement age: no fixed-return figure, and the year still named", () => {
    const reading = nestEggReadingOf(baseline(ROWS, 70), run([70]));
    expect(reading.atRetirement).toMatchObject({
      age: 70,
      year: 2056,
      baseline: null,
    });
    expect(reading.atRetirement?.simulated?.today.median).toBe(1_000_000);
  });

  it("no Projection: nothing to show, and why", () => {
    const reading = nestEggReadingOf(
      { result: null, notConfigured: "no_return_rate" },
      noRun,
    );
    expect(reading).toMatchObject({
      leads: "none",
      atRetirement: null,
      atEnd: null,
      baseline: { absent: "notConfigured", why: "no_return_rate" },
    });
  });
});

describe("fixedNestEggAtRetirement", () => {
  const rows = [
    { year: 2026, age: 40, retirementBalance: 100_000 },
    { year: 2027, age: 41, retirementBalance: 110_000 },
    { year: 2028, age: 42, retirementBalance: 121_000 },
  ];

  it("deflates the retirement age's balance from the first year at the given inflation", () => {
    // 121,000 two years on at 10% a year is 100,000 in the first year's dollars.
    expect(fixedNestEggAtRetirement(rows, 42, 0.1)).toEqual({
      year: 2028,
      nominal: 121_000,
      today: expect.closeTo(100_000, 6),
    });
  });

  it("is today's balance once retired", () => {
    expect(fixedNestEggAtRetirement(rows, 35, 0.1)).toEqual({
      year: 2026,
      nominal: 100_000,
      today: 100_000,
    });
  });

  it("is missing, not $0, when the run has no row at the retirement age", () => {
    expect(fixedNestEggAtRetirement(rows, 70, 0.1)).toBeNull();
    expect(fixedNestEggAtRetirement([], 42, 0.1)).toBeNull();
  });
});
