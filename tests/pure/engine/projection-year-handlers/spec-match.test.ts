/** A category's match split by the parent its money belongs to. The dollars a
 *  gap year credits are in gap-year-draw.test.ts. */
import { describe, expect, it } from "vitest";
import {
  matchByParent,
  pauseStopsMatch,
} from "@/lib/pure/engine/projection-year-handlers/spec-match";
import { portfolioSavingSpecs } from "../../fixtures/gap-year-couple";

const portfolio = portfolioSavingSpecs[0]!;
const retirement = { ...portfolio, parentCategory: "Retirement" };
const noParent = { ...portfolio, parentCategory: undefined };

describe("matchByParent", () => {
  it("adds each spec's match to its own parent; no parent is Retirement", () => {
    const dollars = new Map<unknown, number>([
      [portfolio, 700],
      [retirement, 300],
      [noParent, 200],
    ]);
    const split = matchByParent([portfolio, retirement, noParent], (spec) =>
      dollars.get(spec)!,
    );
    expect(Object.fromEntries(split.get("ira")!)).toEqual({
      Portfolio: 700,
      Retirement: 500,
    });
  });

  it("leaves out a spec with no match", () => {
    expect(matchByParent([portfolio], () => 0).size).toBe(0);
  });
});

describe("pauseStopsMatch", () => {
  it("stops Retirement match that depends on contributing, and nothing else", () => {
    const flat = { ...retirement, matchNeedsContribution: false };
    expect(
      [retirement, noParent, portfolio, flat].map(pauseStopsMatch),
    ).toEqual([true, true, false, false]);
  });
});
