/** The Relocation tool's earliest safe move (relocation-earliest-move.ts), driven by a stub
 *  "does a move in this year still succeed" answer. */
import { describe, expect, it } from "vitest";
import { earliestSafeMove } from "@/lib/pure/retirement/relocation-earliest-move";

// The current scenario's working years 2030-2039, ages 40-49; each year ends $10,000 higher.
const rows = Array.from({ length: 10 }, (_, i) => ({
  year: 2030 + i,
  age: 40 + i + 0.5,
  retirementBalance: 100000 + 10000 * i,
}));
// Every closing balance is worth half in today's dollars.
const search = (holds: (moveYear: number) => boolean) =>
  earliestSafeMove(
    holds,
    rows,
    2030,
    40.5,
    { portfolioTotal: 95000 },
    (value, _year, at) => (at === "end" ? value / 2 : value),
  );

describe("earliestSafeMove", () => {
  it("is the first year whose move succeeds, when a later move can be worse", () => {
    // A move in 2032 keeps a sale's gain dated 2032; a move in 2033-2035 drops it and fails.
    const viable = (y: number) => y === 2032 || y >= 2036;
    expect(search(viable)).toEqual({
      earliestRelocateYear: 2032,
      earliestRelocateAge: 42,
      // 2031 closes at $110,000.
      recommendedPortfolioToRelocate: 55000,
    });
  });

  it("finds an early year even when the last year's move fails", () => {
    expect(search((y) => y === 2031).earliestRelocateYear).toBe(2031);
  });

  it("no year works: no move year, and no portfolio to move with", () => {
    expect(search(() => false)).toEqual({
      earliestRelocateYear: null,
      earliestRelocateAge: null,
      recommendedPortfolioToRelocate: null,
    });
  });

  it("a first-year move needs today's portfolio", () => {
    expect(search((y) => y >= 2030).recommendedPortfolioToRelocate).toBe(95000);
  });

  it("viable now: the projection's first year and today's portfolio, with no search", () => {
    const asked: number[] = [];
    const found = search((y) => {
      asked.push(y);
      return true;
    });
    expect(found).toEqual({
      earliestRelocateYear: 2030,
      earliestRelocateAge: 40,
      recommendedPortfolioToRelocate: 95000,
    });
    expect(asked).toEqual([2030]);
  });

  it("asks once about year 0: the same verdict decides now and the search", () => {
    const asked: number[] = [];
    search((y) => {
      asked.push(y);
      return y === 2031;
    });
    expect(asked).toEqual([2030, 2031]);
  });

  it("stops at the first year that works", () => {
    const asked: number[] = [];
    search((y) => {
      asked.push(y);
      return y >= 2033;
    });
    expect(asked).toEqual([2030, 2031, 2032, 2033]);
  });
});
