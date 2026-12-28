import { describe, it, expect } from "vitest";
import { portfolioPartOfUnmet } from "@/lib/pure/engine/projection-year-handlers/shortfall-parts";

describe("portfolioPartOfUnmet", () => {
  it("takes the part's share from routing and its amount from the unmet need", () => {
    // Routing fell $4,406.86 short of its trial, and Portfolio money could
    // cover all of it; the year's unmet need after tax is $24,055.56, so the
    // Portfolio part is all of that.
    expect(
      portfolioPartOfUnmet(
        { routedUnmetNeed: 4406.86, nonRetirementShortfall: 4406.86 },
        24055.56,
      ),
    ).toBe(24055.56);
  });

  it("keeps routing's share when Portfolio money covers only part of its shortfall", () => {
    // $1,000 of $4,000 routed short: a quarter of $10,000.
    expect(
      portfolioPartOfUnmet(
        { routedUnmetNeed: 4000, nonRetirementShortfall: 1000 },
        10000,
      ),
    ).toBe(2500);
  });

  it("is never more than the unmet need", () => {
    expect(
      portfolioPartOfUnmet(
        { routedUnmetNeed: 500, nonRetirementShortfall: 600 },
        800,
      ),
    ).toBe(800);
  });

  it("a part routing didn't report stays absent", () => {
    expect(portfolioPartOfUnmet({}, 1200)).toBeUndefined();
  });

  it("throws on a part with no routing shortfall to take a share of", () => {
    expect(() =>
      portfolioPartOfUnmet({ nonRetirementShortfall: 10 }, 100),
    ).toThrow(/no routing shortfall/);
    expect(() =>
      portfolioPartOfUnmet(
        { routedUnmetNeed: 0, nonRetirementShortfall: 10 },
        100,
      ),
    ).toThrow(/no routing shortfall/);
  });
});
