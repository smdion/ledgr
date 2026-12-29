/** Which match a pause stops. The dollars a gap year credits are in
 *  gap-year-draw.test.ts. */
import { describe, expect, it } from "vitest";
import { pauseStopsMatch } from "@/lib/pure/engine/projection-year-handlers/spec-match";
import { portfolioSavingSpecs } from "../../fixtures/gap-year-couple";

const portfolio = portfolioSavingSpecs[0]!;
const retirement = { ...portfolio, parentCategory: "Retirement" };
const noParent = { ...portfolio, parentCategory: undefined };

describe("pauseStopsMatch", () => {
  it("stops Retirement match that depends on contributing, and nothing else", () => {
    const flat = { ...retirement, matchNeedsContribution: false };
    expect(
      [retirement, noParent, portfolio, flat].map(pauseStopsMatch),
    ).toEqual([true, true, false, false]);
  });
});
