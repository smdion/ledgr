/**
 * Answer key, Net Worth's contribution rate on the yearly comparison.
 * Worked by hand, never read from `src/`. Invented household: $125,000
 * of gross pay a year.
 *
 * A rate is money in over pay of the same period: a past year's
 * contributions over its pay, and the current year's contributions so
 * far over its pay so far.
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { contributionRate } from "@/lib/pure/net-worth/contribution-rate";

describe("answer key: contribution rate", () => {
  it("networth/H17 [HH-77] half-way through the year, $10,000 in on $125,000 a year is 16.0%", () => {
    // Pay so far 125,000 × 0.5 = 62,500; 10,000 ÷ 62,500 = 0.16.
    const halfYear = { grossIncome: 125_000, isCurrent: true, ytdRatio: 0.5 };
    cents(contributionRate(halfYear, 10_000)!, 0.16);
  });

  it("networth/H17:past [HH-77] a finished year, $20,000 in on $125,000 is 16.0%", () => {
    // 20,000 ÷ 125,000 = 0.16.
    const pastYear = { grossIncome: 125_000, isCurrent: false, ytdRatio: 1 };
    cents(contributionRate(pastYear, 20_000)!, 0.16);
  });
});
