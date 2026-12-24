/** The wealth formula's expected net worth and a year's contribution rate, worked by hand. */
import { describe, expect, it } from "vitest";
import { contributionRate } from "@/lib/pure/net-worth/contribution-rate";
import { expectedNetWorth } from "@/lib/pure/net-worth/expected-net-worth";

describe("expectedNetWorth", () => {
  it("from 40 on: a tenth of age × income", () => {
    // 50 × 120,000 ÷ 10
    expect(expectedNetWorth(50, 120_000)).toBe(600_000);
    expect(expectedNetWorth(40, 120_000)).toBe(480_000);
  });

  it("under 40: each year left until 40 adds one to the 10", () => {
    // 30 × 100,000 ÷ (10 + 10)
    expect(expectedNetWorth(30, 100_000)).toBe(150_000);
  });

  it("no income expects no net worth", () => {
    expect(expectedNetWorth(50, 0)).toBe(0);
  });
});

describe("contributionRate", () => {
  const halfYear = { grossIncome: 100_000, isCurrent: true, ytdRatio: 0.5 };

  it("the current year as it stands, or scaled to a full year", () => {
    // 10,000 ÷ 100,000; then 10,000 ÷ 0.5 = 20,000 ÷ 100,000
    expect(contributionRate(halfYear, 10_000, false)).toBe(0.1);
    expect(contributionRate(halfYear, 10_000, true)).toBe(0.2);
  });

  it("a past year, or a share of the year outside 0 to 1, is never scaled", () => {
    const rate = (change: Partial<typeof halfYear>) =>
      contributionRate({ ...halfYear, ...change }, 10_000, true);
    expect(rate({ isCurrent: false })).toBe(0.1);
    expect(rate({ ytdRatio: 0 })).toBe(0.1);
    expect(rate({ ytdRatio: 1 })).toBe(0.1);
  });

  it("an unknown income has no rate, even with no contributions", () => {
    const unknown = { ...halfYear, grossIncome: null };
    expect(contributionRate(unknown, 10_000, false)).toBeNull();
    expect(contributionRate(unknown, undefined, false)).toBeNull();
  });

  it("no contributions or no income is 0", () => {
    expect(contributionRate(halfYear, undefined, true)).toBe(0);
    expect(contributionRate(halfYear, null, true)).toBe(0);
    expect(contributionRate({ ...halfYear, grossIncome: 0 }, 5_000, true)).toBe(
      0,
    );
  });
});
