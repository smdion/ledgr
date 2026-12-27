/** Who a contribution surface lists in a view, and the money and paychecks its period divides. */
import { describe, expect, it } from "vitest";
import {
  showsMatch,
  shownPeople,
} from "@/components/contributions/shown-people";
import { withoutExtraPayday } from "@/lib/pure/contributions/extra-payday-money";

type Person = Parameters<typeof withoutExtraPayday>[0];

/** The same figures in every view. */
const everyView = <T>(view: T) => ({
  projected: view,
  blended: view,
  ytd: view,
});

/** One brokerage card: `own` and `match` a year. */
const card = (own: number, match: number) => ({
  parentCategory: "Portfolio",
  views: everyView({
    employeeContrib: own,
    employerMatch: match,
    totalContrib: own + match,
  }),
});

/** A person with these cards, whose totals are a 401(k)'s $7,800 beside `own` and `match`. */
const person = (
  name: string,
  checksThisYear: number,
  accountTypes: (Person["accountTypes"][number] & { endedJob?: true })[],
  { own, match } = { own: 0, match: 0 },
) => ({
  name,
  checksThisYear,
  accountTypes,
  totals: {
    views: everyView({
      retirementWithoutMatch: 7_800,
      retirementWithMatch: 7_800,
      portfolioWithoutMatch: own,
      portfolioWithMatch: own + match,
      totalWithoutMatch: 7_800 + own,
      totalWithMatch: 7_800 + own + match,
      compensation: 81_000,
    }),
  },
});

const alex = person("Alex", 24, [card(0, 0)]);
const sam = person("Sam", 0, [{ ...card(0, 0), endedJob: true }]);
const pat = person("Pat", 26, []);
const names = (shown: { people: { name: string }[] }) =>
  shown.people.map((p) => p.name);

describe("shownPeople", () => {
  it("lists a person with only an ended job's line outside Projected, at the household's checks", () => {
    const soFar = shownPeople([alex, sam, pat], "ytd", "annual");
    expect(names(soFar)).toEqual(["Alex", "Sam"]);
    expect(soFar.avgPeriodsPerYear).toBe(24);
    expect(soFar.people[1]!.checksThisYear).toBe(24);
    const projected = shownPeople([alex, sam, pat], "projected", "annual");
    expect(names(projected)).toEqual(["Alex"]);
  });

  it("also lists whom the surface counts with no card", () => {
    const shown = shownPeople(
      [alex, pat],
      "projected",
      "annual",
      (p) => p.name === "Pat",
    );
    expect(names(shown)).toEqual(["Alex", "Pat"]);
    expect(shown.avgPeriodsPerYear).toBe(25);
  });

  it("leaves an extra payday's money out per paycheck only, from the card and the totals", () => {
    // $300 and a $45 match on each of 27 checks: 8,100 and 1,215.
    const extraPayday = {
      projected: { contributions: 300, employerMatch: 45 },
    };
    const own = { own: 8_100, match: 1_215 };
    const kim = person(
      "Kim",
      26,
      [{ ...card(8_100, 1_215), extraPayday }],
      own,
    );
    const viewOf = (period: "paycheck" | "monthly") => {
      const [p] = shownPeople([kim], "projected", period).people;
      return {
        card: p!.accountTypes[0]!.views.projected,
        totals: p!.totals.views.projected,
      };
    };
    expect(viewOf("monthly")).toEqual({
      card: kim.accountTypes[0]!.views.projected,
      totals: kim.totals.views.projected,
    });
    expect(viewOf("paycheck")).toEqual({
      card: {
        employeeContrib: 300 * 26,
        employerMatch: 45 * 26,
        totalContrib: 345 * 26,
      },
      totals: {
        retirementWithoutMatch: 7_800,
        retirementWithMatch: 7_800,
        portfolioWithoutMatch: 300 * 26,
        portfolioWithMatch: 345 * 26,
        totalWithoutMatch: 600 * 26,
        totalWithMatch: 645 * 26,
        compensation: 81_000,
      },
    });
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
