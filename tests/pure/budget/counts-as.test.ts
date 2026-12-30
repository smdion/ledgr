/** The budget's money by what each line counts as. Invented lines; the sums are done by hand. */
import { describe, expect, it } from "vitest";
import { COUNTS_AS_RANGES } from "@/lib/config/counts-as";
import type { CountsAs } from "@/lib/config/enum-values";
import { budgetByCountsAs, rangeStanding } from "@/lib/pure/budget/counts-as";

let nextId = 1;
const line = (
  subcategory: string,
  countsAs: CountsAs | null,
  amounts: number[],
  contributionAccountId: number | null = null,
) => ({
  id: nextId++,
  category: "Home",
  subcategory,
  amounts,
  countsAs,
  contributionAccountId,
});
const ONE_COLUMN = { columnLabels: ["Standard"], columnMonths: null };

describe("[HH-31] budgetByCountsAs", () => {
  it("adds lines up by what they count as, whatever their category, unsorted last", () => {
    const counted = budgetByCountsAs(
      [
        line("Odds and ends", null, [50]),
        line("Groceries", "food", [600]),
        line("Mortgage", "housing", [2100]),
        line("Repairs", "housing", [150]),
      ],
      0,
      ONE_COLUMN,
    );
    expect(counted.map((c) => [c.countsAs, c.annual])).toEqual([
      ["housing", 27000],
      ["food", 7200],
      [null, 600],
    ]);
    expect(counted[0]!.lines.map((l) => [l.name, l.annual])).toEqual([
      ["Mortgage", 25200],
      ["Repairs", 1800],
    ]);
  });

  it("leaves out a line linked to a contribution, which is counted as one", () => {
    expect(
      budgetByCountsAs([line("Roth IRA", "saving", [500], 7)], 0, ONE_COLUMN),
    ).toEqual([]);
  });

  it("weights the columns by their months, or reads the chosen one", () => {
    const lines = [line("Groceries", "food", [600, 900])];
    const columnLabels = ["Winter", "Summer"];
    // $600 × 8 + $900 × 4
    expect(
      budgetByCountsAs(lines, 0, { columnLabels, columnMonths: [8, 4] })[0]!
        .annual,
    ).toBe(8400);
    expect(
      budgetByCountsAs(lines, 1, { columnLabels, columnMonths: null })[0]!
        .annual,
    ).toBe(10800);
  });
});

describe("[HH-31] rangeStanding", () => {
  const giving = COUNTS_AS_RANGES.giving!;
  const housing = COUNTS_AS_RANGES.housing!;

  it("meets a goal from the range's low end up", () => {
    expect(rangeStanding(0.05, giving)).toEqual({
      place: "below",
      isMet: false,
    });
    expect(rangeStanding(0.1, giving).isMet).toBe(true);
    expect(rangeStanding(0.2, giving)).toEqual({
      place: "onTarget",
      isMet: true,
    });
  });

  it("meets a limit at or under the range's high end", () => {
    expect(rangeStanding(0.2, housing)).toEqual({
      place: "below",
      isMet: true,
    });
    expect(rangeStanding(0.35, housing)).toEqual({
      place: "onTarget",
      isMet: true,
    });
    expect(rangeStanding(0.38, housing)).toEqual({
      place: "above",
      isMet: false,
    });
  });
});
