/** Who a contribution surface lists in a view, and the paychecks its period divides. */
import { describe, expect, it } from "vitest";
import {
  showsMatch,
  shownPeople,
} from "@/components/contributions/shown-people";

/** A person with these cards. */
const person = (
  name: string,
  checksThisYear: number,
  accountTypes: { endedJob?: true }[],
) => ({ name, checksThisYear, accountTypes });

const alex = person("Alex", 24, [{}]);
const sam = person("Sam", 0, [{ endedJob: true }]);
const pat = person("Pat", 26, []);
const names = (shown: { people: { name: string }[] }) =>
  shown.people.map((p) => p.name);

describe("shownPeople", () => {
  it("lists a person with only an ended job's line outside Projected, at the household's checks", () => {
    const soFar = shownPeople([alex, sam, pat], "ytd");
    expect(names(soFar)).toEqual(["Alex", "Sam"]);
    expect(soFar.avgPeriodsPerYear).toBe(24);
    expect(soFar.people[1]!.checksThisYear).toBe(24);
    const projected = shownPeople([alex, sam, pat], "projected");
    expect(names(projected)).toEqual(["Alex"]);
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
