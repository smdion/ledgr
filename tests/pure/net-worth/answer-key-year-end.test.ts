/**
 * Answer key, HH-21: the year-end history's net worth changes, and the row
 * read as today's.
 *
 * The rules, and where they come from:
 * - Every year-level figure reads the year-end rows (DESIGN § Historical as
 *   Single Source of Truth). A year's change is its net worth less the year
 *   before's, and its percent is that change over the size (absolute value)
 *   of the year before's net worth, so a rise from below zero reads as a
 *   rise; the change to the latest year is the latest year's net worth less
 *   this year's (docs/FIGURES.md § Trends, Year-over-Year History: Change,
 *   Change %, Change to the latest year). A first year has none, and a
 *   year before at $0 gives no percent (RULES § The Holistic Rule, rule 1:
 *   absent is a state, not zero). A change is whole cents, as money is
 *   stored (RULES § Pure Business Logic Boundary, rule 6).
 * - Today's row is the live one, else the as-of year's finalized row. With
 *   neither, there is none: an earlier year's row is never read as today's
 *   (CALCULATIONS HH-21).
 *
 * Every figure is invented, and every expected value is worked by hand.
 */
import { describe, expect, it } from "vitest";
import {
  netWorthChangeBetween,
  withNetWorthChanges,
} from "@/lib/pure/net-worth/year-end-change";
import { asOfYearRow } from "@/lib/pure/net-worth/as-of-year";
import { cents } from "../../fixtures/answer-key";

describe("answer key: year-end net worth changes (HH-21)", () => {
  // Net worth 200,000 (2023), 180,000 (2024), 250,000 (2025), given out of
  // order. 2024: 180,000 − 200,000 = −20,000, −20,000 ÷ 200,000 = −10%.
  // 2025: 250,000 − 180,000 = 70,000, 70,000 ÷ 180,000 = 38.89%. To the
  // latest (2025): 2023 is 50,000 short of it, 2024 70,000, 2025 0.
  it("networth/HH21-changes [HH-21] each year's change from the year before, and to the latest year", () => {
    const rows = withNetWorthChanges([
      { year: 2025, netWorth: 250_000 },
      { year: 2023, netWorth: 200_000 },
      { year: 2024, netWorth: 180_000 },
    ]);
    expect(rows.map((r) => r.year)).toEqual([2025, 2023, 2024]);
    const [y2025, y2023, y2024] = rows;
    expect(y2023!.change).toBeNull();
    expect(y2023!.changePercent).toBeNull();
    cents(
      {
        change2024: y2024!.change ?? NaN,
        change2025: y2025!.change ?? NaN,
        toLatest2023: y2023!.changeToLatest,
        toLatest2024: y2024!.changeToLatest,
        toLatest2025: y2025!.changeToLatest,
      },
      {
        change2024: -20_000,
        change2025: 70_000,
        toLatest2023: 50_000,
        toLatest2024: 70_000,
        toLatest2025: 0,
      },
    );
    expect(y2024!.changePercent).toBeCloseTo(-0.1, 10);
    expect(y2025!.changePercent).toBeCloseTo(70_000 / 180_000, 10);
  });

  // 0 → 5,000.10: a change of 5,000.10 and no percent of $0. 1,000.10 →
  // 1,000.30: 0.20 to the cent.
  it("networth/HH21-between [HH-21] a change from $0 has no percent; a change is to the cent", () => {
    const fromZero = netWorthChangeBetween(0, 5_000.1);
    cents(fromZero.change, 5_000.1);
    expect(fromZero.changePercent).toBeNull();
    expect(netWorthChangeBetween(1_000.1, 1_000.3).change).toBe(0.2);
  });

  // −20,000 (2024) → 10,000 (2025): 10,000 − (−20,000) = 30,000, over the
  // size of the year before, 20,000: +150% (a rise, though the year before
  // was below zero). To the latest: 2024 is 30,000 short, 2025 0.
  it("networth/HH21-negative [HH-21] a rise from a negative year before is a positive percent of its size", () => {
    const [y2024, y2025] = withNetWorthChanges([
      { year: 2024, netWorth: -20_000 },
      { year: 2025, netWorth: 10_000 },
    ]);
    cents(
      {
        change2025: y2025!.change ?? NaN,
        toLatest2024: y2024!.changeToLatest,
        toLatest2025: y2025!.changeToLatest,
      },
      { change2025: 30_000, toLatest2024: 30_000, toLatest2025: 0 },
    );
    expect(y2025!.changePercent).toBeCloseTo(1.5, 10);
  });

  // History: 2024 and 2025 finalized. A live row is today's row, as of 2026
  // and as of 2025 alike. With no live row, as of 2025 today's row is
  // 2025's finalized row, and as of 2026 there is none (not 2025's).
  it("networth/HH21-today [HH-21] today's row is the live one, else the as-of year's, never an earlier year's", () => {
    const finalized = [
      { year: 2024, isCurrent: false },
      { year: 2025, isCurrent: false },
    ];
    const live = { year: 2026, isCurrent: true };
    expect(asOfYearRow([...finalized, live], 2026)).toBe(live);
    expect(asOfYearRow([...finalized, live], 2025)).toBe(live);
    expect(asOfYearRow(finalized, 2025)).toBe(finalized[1]);
    expect(asOfYearRow(finalized, 2026)).toBeNull();
  });
});
