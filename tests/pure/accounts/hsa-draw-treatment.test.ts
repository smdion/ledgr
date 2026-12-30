/**
 * One sentence for how a projection treats an HSA withdrawal, shown in
 * Taxes, the projection table and the methodology — built from the
 * configured age and rate.
 */
import { describe, it, expect } from "vitest";
import { HSA_DRAW_TREATMENT } from "@/lib/config/eligibility-labels";

describe("HSA_DRAW_TREATMENT", () => {
  it("says the projection's assumption, with the configured age and rate", () => {
    expect(HSA_DRAW_TREATMENT).toBe(
      "HSA withdrawals after the year the owner turns 65 are assumed to pay " +
        "medical costs, so they aren't taxed. Before that, an HSA is drawn " +
        "last, and taxed as income plus a 20% penalty.",
    );
  });
});
