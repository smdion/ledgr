import { describe, expect, it } from "vitest";
import { returnNotCovered } from "@/lib/pure/tax/return-coverage";

const YEAR = 2026;
const person = (birthYear: number, hasPay = true) => ({ birthYear, hasPay });

describe("returnNotCovered: one or two adults on one return", () => {
  it("two people with pay on a one-person status file two returns", () => {
    const couple = [person(1985), person(1987)];
    for (const status of ["Single", "HOH", "QSS"] as const)
      expect(returnNotCovered(status, couple, YEAR)).toBe("twoReturns");
    expect(returnNotCovered("MFJ", couple, YEAR)).toBeNull();
  });

  it("one person's pay fits on one return, whoever else is listed", () => {
    const oneEarner = [person(1985), person(1987, false)];
    expect(returnNotCovered("Single", oneEarner, YEAR)).toBeNull();
    expect(returnNotCovered("HOH", [person(1985)], YEAR)).toBeNull();
  });

  it("a third adult isn't covered on any status, with or without pay", () => {
    const three = [person(1985), person(1987), person(1955, false)];
    for (const status of ["MFJ", "Single", null] as const)
      expect(returnNotCovered(status, three, YEAR)).toBe("threeAdults");
  });

  it("a child listed as a person is no adult until the year they turn 18", () => {
    const withChild = (born: number) => [
      person(1985),
      person(1987),
      person(born, false),
    ];
    expect(returnNotCovered("MFJ", withChild(2009), YEAR)).toBeNull();
    expect(returnNotCovered("MFJ", withChild(2008), YEAR)).toBe("threeAdults");
    // A teenager's summer job doesn't make a single parent two earners.
    const parentAndTeen = [person(1985), person(2010)];
    expect(returnNotCovered("HOH", parentAndTeen, YEAR)).toBeNull();
  });

  it("with no status set there is no return to work out, for one person or two", () => {
    for (const people of [[person(1985)], [person(1985), person(1987, false)]])
      expect(returnNotCovered(null, people, YEAR)).toBe("noFilingStatus");
    // Nobody entered yet: nothing to ask about.
    expect(returnNotCovered(null, [], YEAR)).toBeNull();
  });
});
