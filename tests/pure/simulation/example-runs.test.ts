import { describe, expect, it } from "vitest";
import {
  exampleRunBalances,
  exampleRunTrials,
} from "@/lib/pure/simulation/example-runs";

describe("exampleRunTrials", () => {
  it("picks the runs ranked at 10%, 50% and 90% by end balance, never the worst or best", () => {
    // Trial i ends at (20 - i) * 100: trial 19 is the worst, trial 0 the best.
    const ends = Array.from({ length: 20 }, (_, i) => (20 - i) * 100);
    // Ranks round(0.1 * 19) = 2, round(0.5 * 19) = 10, round(0.9 * 19) = 17.
    expect(exampleRunTrials(ends)).toEqual({ low: 17, middle: 9, high: 2 });
  });

  it("ties rank by trial order", () => {
    const ends = Array.from({ length: 10 }, () => 0);
    expect(exampleRunTrials(ends)).toEqual({ low: 1, middle: 5, high: 8 });
  });

  it("fewer than 10 trials give none", () => {
    expect(exampleRunTrials([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBeNull();
  });
});

describe("exampleRunBalances", () => {
  it("reads each picked trial's balance in a year", () => {
    expect(
      exampleRunBalances({ low: 2, middle: 0, high: 1 }, [10, 30, 5]),
    ).toEqual({ low: 5, middle: 10, high: 30 });
  });
});
