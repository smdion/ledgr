import { describe, it, expect } from "vitest";
import { contributionsSummaryLine } from "@/lib/pure/advice/plain-summary";

describe("contributionsSummaryLine", () => {
  it("says the rate, the dollars, what's counted and the next step", () => {
    expect(
      contributionsSummaryLine({
        rate: 0.293,
        annualAmount: 77_000,
        matchIncluded: false,
        includePortfolio: true,
        nextAction: { action: "Pat 401k: $5,642.34 of room" },
      }),
    ).toBe(
      "You're saving 29% of your pay — $77,000.00 a year (before employer match). Next: Pat 401k: $5,642.34 of room.",
    );
  });

  it("says after the next step whether it fits the monthly budget", () => {
    expect(
      contributionsSummaryLine({
        rate: 0.1,
        annualAmount: 12_000,
        matchIncluded: true,
        includePortfolio: true,
        nextAction: {
          action: "Save $1,500.00 more a month",
          budgetFit: { left: 1_400, shortBy: 100 },
        },
      }),
    ).toMatch(
      / Next: Save \$1,500\.00 more a month\. Doesn't fit your monthly budget, which leaves \$1,400\.00 before savings goals: \$100\.00 short\.$/,
    );
  });

  it("notes a retirement-only rate and leaves out an empty next step", () => {
    expect(
      contributionsSummaryLine({
        rate: 0.249,
        annualAmount: 66_000,
        matchIncluded: true,
        includePortfolio: false,
        nextAction: null,
      }),
    ).toBe(
      "You're saving 25% of your pay — $66,000.00 a year (retirement accounts only, employer match included).",
    );
  });
});
