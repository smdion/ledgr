/** The savings pool shared over its funds, worked by hand. */
import { describe, expect, it } from "vitest";
import { splitPool } from "@/lib/pure/savings/split-pool";
import { sumBy } from "@/lib/utils/math";

const funds = (...amounts: number[]) =>
  amounts.map((amount, i) => ({ goalId: i + 1, amount }));

/** Each amount to the cent: the last fund's can carry float noise below one. */
const split = (amounts: number[], pool: number) =>
  splitPool(funds(...amounts), pool).map((f) => Number(f.amount.toFixed(2)));

describe("splitPool", () => {
  it("grows or shrinks every fund in proportion", () => {
    // 300 and 200 are 60% and 40%
    expect(split([300, 200], 1_000)).toEqual([600, 400]);
    expect(split([300, 200], 250)).toEqual([150, 100]);
  });

  it("shares evenly when no fund has an amount, the last taking the odd cent", () => {
    // 100 ÷ 3 = 33.33 and 1 cent left
    expect(split([0, 0, 0], 100)).toEqual([33.33, 33.33, 33.34]);
  });

  it("gives the cents that rounding leaves to the last fund, either way", () => {
    // 3 × 33.33 = 99.99, 1 cent short
    expect(split([1, 1, 1], 100)).toEqual([33.33, 33.33, 33.34]);
    // 6 × 16.67 = 100.02, 2 cents over
    expect(split([1, 1, 1, 1, 1, 1], 100)).toEqual([
      16.67, 16.67, 16.67, 16.67, 16.67, 16.65,
    ]);
  });

  it("adds up to the pool, and keeps each fund's other fields", () => {
    const shared = splitPool(funds(120, 75.5, 310.25), 777.77);
    expect(sumBy(shared, (f) => f.amount)).toBeCloseTo(777.77, 6);
    expect(shared.map((f) => f.goalId)).toEqual([1, 2, 3]);
  });

  it("no funds, nothing to share", () => {
    expect(splitPool([], 100)).toEqual([]);
  });
});
