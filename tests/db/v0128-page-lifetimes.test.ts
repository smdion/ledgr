/** The Portfolio lifetime the Performance page worked out from the stored yearly totals (lib/db/migrate/
 *  v0128-page-lifetimes.ts): each category's latest, and what only Portfolio's own rows held. */
import { describe, expect, it } from "vitest";
import {
  fillPageLifetimes,
  pageOpenings,
  storedOrComputedReturn,
} from "@/lib/db/migrate/v0128-page-lifetimes";
import type { AnnualCategory } from "@/lib/pure/investments/annual-rollups";

const row = (
  category: AnnualCategory,
  year: number,
  yearlyGainLoss: number,
  lifetimeGains: number,
) => ({
  category,
  year,
  beginningBalance: 0,
  totalContributions: 0,
  yearlyGainLoss,
  endingBalance: 0,
  employerContributions: 0,
  distributions: 0,
  fees: 0,
  rollovers: 0,
  lifetimeGains,
  lifetimeContributions: 0,
  lifetimeMatch: 0,
  isFinalized: true,
});

/** 2025's open Portfolio row beside the finalized rows given, its lifetime gains to the cent. */
function portfolioGains(...rows: ReturnType<typeof row>[]): number {
  const portfolio = { ...row("Portfolio", 2025, 0, 0), isFinalized: false };
  const all = [...rows, portfolio];
  fillPageLifetimes(all, pageOpenings(all), new Set());
  return Number(portfolio.lifetimeGains.toFixed(2));
}

describe("a year's Portfolio lifetime", () => {
  it.each([
    [
      "the categories' lifetimes, with no earlier Portfolio row",
      25_000,
      [
        row("401k/IRA", 2024, 4_000, 20_000),
        row("401k/IRA", 2025, 5_000, 25_000),
      ],
    ],
    [
      "a closed category's last lifetime too",
      8_000,
      [
        row("Brokerage", 2022, 0, 3_000),
        row("Portfolio", 2022, 0, 3_000),
        row("401k/IRA", 2025, 5_000, 5_000),
      ],
    ],
    [
      "nothing of a doubled earlier Portfolio lifetime",
      25_000,
      [
        row("401k/IRA", 2024, 4_000, 20_000),
        row("Portfolio", 2024, 8_000, 40_000),
        row("401k/IRA", 2025, 5_000, 25_000),
      ],
    ],
    [
      "history kept only in Portfolio rows when the categories open at 0",
      16_000,
      [
        row("Portfolio", 2020, 2_000, 7_000),
        row("401k/IRA", 2021, 4_000, 4_000),
        row("401k/IRA", 2025, 5_000, 9_000),
      ],
    ],
    [
      "nothing more when the categories open at the cumulative total",
      16_000,
      [
        row("Portfolio", 2020, 2_000, 7_000),
        row("401k/IRA", 2021, 4_000, 11_000),
        row("401k/IRA", 2025, 5_000, 16_000),
      ],
    ],
    [
      "Portfolio-only history before categories that start this year",
      12_000,
      [
        row("Portfolio", 2024, 2_000, 7_000),
        row("401k/IRA", 2025, 5_000, 5_000),
      ],
    ],
    [
      // 3,000 + Brokerage's 4,500 + (10,000 − its carried-in 4,000).
      "a later-starting category's old part once",
      13_500,
      [
        row("Portfolio", 2019, 0, 10_000),
        row("401k/IRA", 2020, 1_000, 1_000),
        row("Brokerage", 2022, 500, 4_500),
        row("401k/IRA", 2025, 500, 3_000),
      ],
    ],
    [
      // 4,000 + HSA's 200 + (10,000 − 401k/IRA's carried-in 3,000).
      "only the part not carried in, when first-year openings are mixed",
      11_200,
      [
        row("Portfolio", 2019, 0, 10_000),
        row("401k/IRA", 2020, 500, 3_500),
        row("HSA", 2020, 200, 200),
        row("401k/IRA", 2025, 500, 4_000),
      ],
    ],
    [
      "what a category new this year carried in once",
      7_500,
      [row("Portfolio", 2024, 0, 7_000), row("HSA", 2025, 500, 2_500)],
    ],
    [
      "negative Portfolio-only gains",
      -1_500,
      [row("Portfolio", 2024, 0, -2_000), row("401k/IRA", 2025, 500, 500)],
    ],
    [
      // 1,400 + (500 − 401k/IRA's carried-in 1,200).
      "a part below 0 left after a category's carry-in",
      700,
      [
        row("Portfolio", 2019, 0, 500),
        row("401k/IRA", 2020, 100, 1_300),
        row("401k/IRA", 2025, 100, 1_400),
      ],
    ],
    [
      // 500.33 + (1,000.10 − 400.05).
      "cents",
      1_100.38,
      [
        row("Portfolio", 2020, 0, 1_000.1),
        row("401k/IRA", 2021, 0.2, 400.25),
        row("401k/IRA", 2025, 100.08, 500.33),
      ],
    ],
  ])("counts %s", (_, expected, rows) => {
    expect(portfolioGains(...rows)).toBe(expected);
  });
});

describe("storedOrComputedReturn", () => {
  const stored = {
    ...row("Portfolio", 2023, 500, 0),
    beginningBalance: 1,
    annualReturnPct: null,
  };

  it("keeps a stored return, and works out one that isn't stored", () => {
    expect(storedOrComputedReturn({ ...stored, annualReturnPct: 0.05 })).toBe(
      0.05,
    );
    expect(storedOrComputedReturn(stored)).toBe(500);
    expect(
      storedOrComputedReturn({ ...stored, beginningBalance: 0 }),
    ).toBeNull();
  });
});
