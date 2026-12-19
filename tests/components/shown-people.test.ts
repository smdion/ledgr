/** Who a contribution surface lists in a view, and the paychecks their money is divided by. */
import { describe, expect, it } from "vitest";
import {
  showsMatch,
  shownPeople,
} from "@/components/contributions/shown-people";

const endedJob = { preTax: 1500, taxFree: 0, afterTax: 0, hsa: 0 };
const alex = { name: "Alex", checksThisYear: 24, accountTypes: [{}] };
const sam = { name: "Sam", checksThisYear: 0, accountTypes: [{ endedJob }] };
const pat = { name: "Pat", checksThisYear: 26, accountTypes: [] };
const names = (shown: { people: { name: string }[] }) =>
  shown.people.map((p) => p.name);

describe("shownPeople", () => {
  it("lists a person with only an ended job's line outside Projected, at the household's checks", () => {
    const soFar = shownPeople([alex, sam, pat], "ytd");
    expect(names(soFar)).toEqual(["Alex", "Sam"]);
    expect(soFar.avgPeriodsPerYear).toBe(24);
    expect(soFar.people[1]!.checksThisYear).toBe(24);
    expect(names(shownPeople([alex, sam, pat], "projected"))).toEqual(["Alex"]);
  });

  it("also lists whom the surface counts with no card", () => {
    const shown = shownPeople(
      [alex, pat],
      "projected",
      (p) => p.name === "Pat",
    );
    expect(names(shown)).toEqual(["Alex", "Pat"]);
    expect(shown.avgPeriodsPerYear).toBe(25);
  });
});

describe("showsMatch", () => {
  it("is true for a planned match, or an ended job's so far", () => {
    const card = (planned: number, ytd: number) => ({
      employerMatch: planned,
      views: {
        projected: { employerMatch: planned },
        blended: { employerMatch: ytd },
        ytd: { employerMatch: ytd },
      },
    });
    expect(showsMatch(card(600, 0), "ytd")).toBe(true);
    expect(showsMatch(card(0, 300), "ytd")).toBe(true);
    expect(showsMatch(card(0, 300), "projected")).toBe(false);
  });
});
