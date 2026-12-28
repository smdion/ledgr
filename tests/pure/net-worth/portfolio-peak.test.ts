import { describe, it, expect } from "vitest";
import { portfolioPeak } from "@/lib/pure/net-worth/portfolio-peak";

const january = { date: "2026-01-01", total: 100_000 };
const february = { date: "2026-02-01", total: 125_000 };
const march = { date: "2026-03-01", total: 120_000 };

describe("portfolioPeak", () => {
  it("is the highest total, and how far the latest is below it, in any order", () => {
    // 120,000 is 5,000 below 125,000, or 4%.
    for (const snapshots of [
      [january, february, march],
      [march, january, february],
    ])
      expect(portfolioPeak(snapshots)).toEqual({
        peak: february,
        below: 5_000,
        belowShare: 0.04,
      });
  });

  it("is the latest when nothing was higher", () => {
    expect(portfolioPeak([january, february])).toEqual({
      peak: february,
      below: 0,
      belowShare: 0,
    });
  });

  it("is null with no snapshot", () => {
    expect(portfolioPeak([])).toBeNull();
  });
});
