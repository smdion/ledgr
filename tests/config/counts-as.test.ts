/**
 * Dave Ramsey's ranges, copied from his "Recommended Percentages" form (read 2026-12-29), not from
 * Ledgr's config.
 */
import { describe, expect, it } from "vitest";
import { COUNTS_AS_LABELS, COUNTS_AS_RANGES } from "@/lib/config/counts-as";
import { COUNTS_AS_VALUES } from "@/lib/config/enum-values";

const ON_THE_FORM = {
  Giving: [10, 15],
  Saving: [10, 15],
  Food: [5, 15],
  Utilities: [5, 10],
  Housing: [25, 35],
  Transportation: [10, 15],
  Clothing: [2, 7],
  "Medical/Health": [5, 10],
  Insurance: [10, 25],
  Personal: [5, 10],
  Recreation: [5, 10],
  Debts: [5, 10],
};

describe("what a budget line counts as", () => {
  it("[HH-31] holds the form's 12 categories with the form's ranges", () => {
    const held = COUNTS_AS_VALUES.flatMap((countsAs) => {
      const range = COUNTS_AS_RANGES[countsAs];
      return range
        ? [
            [
              COUNTS_AS_LABELS[countsAs],
              [Math.round(range.low * 100), Math.round(range.high * 100)],
            ],
          ]
        : [];
    });
    expect(Object.fromEntries(held)).toEqual(ON_THE_FORM);
  });

  it("has goals for giving and saving only, and no range for a line kept out", () => {
    expect(COUNTS_AS_VALUES.filter((c) => COUNTS_AS_RANGES[c]?.isGoal)).toEqual(
      ["giving", "saving"],
    );
    expect(COUNTS_AS_RANGES.not_compared).toBeNull();
  });
});
