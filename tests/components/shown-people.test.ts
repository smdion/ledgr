/** Who a contribution surface lists in a view, and the paychecks its period divides. */
import { describe, expect, it } from "vitest";
import {
  showsMatch,
  shownPeople,
} from "@/components/contributions/shown-people";

/** An account's money in one view, and the $11,300 left of its limit. */
const money = (employeeContrib: number, employerMatch: number) => ({
  employeeContrib,
  employerMatch,
  totalContrib: employeeContrib + employerMatch,
  fundingPct: 0.5388,
  fundingMissing: 11_300,
  pctOfSalaryToMax: null,
});
const roth = (taxFree: number) => ({
  preTax: 0,
  taxFree,
  afterTax: 0,
  hsa: 0,
});
const current = {
  views: {
    projected: money(7_200, 0),
    blended: money(7_200, 0),
    ytd: money(5_400, 0),
  },
  taxSides: { projected: roth(7_200), blended: roth(7_200), ytd: roth(5_400) },
};
/** A first job's $6,000 and its $3,000 match: it plans nothing more. */
const ended = {
  endedJob: true as const,
  views: {
    projected: money(0, 0),
    blended: money(6_000, 3_000),
    ytd: money(6_000, 3_000),
  },
  taxSides: { projected: roth(0), blended: roth(6_000), ytd: roth(6_000) },
};

/** A person with these cards. */
const person = (
  name: string,
  checksThisYear: number,
  accountTypes: (typeof current | typeof ended)[],
) => ({ name, checksThisYear, accountTypes });

const alex = person("Alex", 24, [current]);
const sam = person("Sam", 0, [ended]);
const pat = person("Pat", 26, []);
const names = (shown: { people: { name: string }[] }) =>
  shown.people.map((p) => p.name);

describe("shownPeople", () => {
  it("lists a person with only an ended job's line in every view, at the household's checks", () => {
    for (const view of ["projected", "blended", "ytd"] as const) {
      const shown = shownPeople([alex, sam, pat], view);
      expect(names(shown)).toEqual(["Alex", "Sam"]);
      expect(shown.avgPeriodsPerYear).toBe(24);
      expect(shown.people[1]!.checksThisYear).toBe(24);
    }
  });

  it("Projected shows an ended job's line with the money it brought, and the same limit", () => {
    const [{ accountTypes }] = shownPeople(
      [person("Ari", 24, [current, ended])],
      "projected",
    ).people as [typeof alex];
    expect(accountTypes.map((a) => a.views.projected)).toEqual([
      money(7_200, 0),
      money(6_000, 3_000),
    ]);
    expect(accountTypes.map((a) => a.taxSides.projected.taxFree)).toEqual([
      7_200, 6_000,
    ]);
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
