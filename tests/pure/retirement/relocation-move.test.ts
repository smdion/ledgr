/**
 * The Relocation FI projection's two tables (fictional figures, worked by hand).
 */
import { describe, it, expect } from "vitest";
import {
  blendedPath,
  comparisonRows,
} from "@/lib/pure/retirement/relocation-move";

const engineRow = (year: number, balance: number) => ({
  year,
  age: year - 1990 + 0.5,
  retirementBalance: balance,
  totalEmployee: 100,
  totalEmployer: 50,
  projectedExpenses: 40000,
});

describe("comparisonRows", () => {
  it("puts each year of the move-now run beside the current run's, with its adjustment and purchase cash", () => {
    const rows = comparisonRows(
      [engineRow(2026, 1000), engineRow(2027, 2000)],
      [engineRow(2026, 900), engineRow(2027, 1800), engineRow(2028, 2500)],
      new Set([2027]),
      new Map([[2026, -500]]),
    );
    expect(rows).toEqual([
      {
        year: 2026,
        age: 36,
        currentContribution: 150,
        currentBalance: 1000,
        relocationContribution: 150,
        relocationBalance: 900,
        delta: -100,
        relocationExpenses: 40000,
        hasAdjustment: false,
        largePurchaseImpact: -500,
      },
      {
        year: 2027,
        age: 37,
        currentContribution: 150,
        currentBalance: 2000,
        relocationContribution: 150,
        relocationBalance: 1800,
        delta: -200,
        relocationExpenses: 40000,
        hasAdjustment: true,
        largePurchaseImpact: 0,
      },
    ]);
  });
});

describe("blendedPath", () => {
  it("the years from the move are the relocation's: their adjustment and purchase cash count", () => {
    const projectionByYear = [2026, 2027, 2028].map((year) => ({
      ...engineRow(year, 1000 * (year - 2025)),
      phase: "accumulation" as const,
    }));
    // eslint-disable-next-line no-restricted-syntax -- a minimal run: blendedPath and assessPlan read only these fields
    const run = { projectionByYear } as unknown as Parameters<
      typeof blendedPath
    >[0];
    const path = blendedPath(
      run,
      2027,
      new Set([2026, 2028]),
      new Map([
        [2026, -300],
        [2028, -700],
      ]),
    );
    expect(
      path.rows.map((r) => [
        r.year,
        r.phase,
        r.hasAdjustment,
        r.largePurchaseImpact,
      ]),
    ).toEqual([
      [2026, "current", false, 0],
      [2027, "relocation", false, 0],
      [2028, "relocation", true, -700],
    ]);
    expect(path.balanceAtRetirement).toBe(3000);
  });
});
