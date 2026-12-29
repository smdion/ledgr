import { describe, expect, it } from "vitest";
import { returnCoverage } from "@/lib/pure/tax/return-coverage";

const YEAR = 2026;
const person = (birthYear: number, hasPay = true) => ({ birthYear, hasPay });
const primary = (birthYear: number, hasPay = true) => ({
  ...person(birthYear, hasPay),
  isPrimary: true,
});
const covered = {
  notCovered: null,
  projection: null,
  thirdAdultLeftOut: false,
};
const withoutThird = { ...covered, thirdAdultLeftOut: true };
/** The Projection says the same, but with no status it doesn't run. */
const not = (notCovered: string) => ({
  notCovered,
  projection: notCovered === "noFilingStatus" ? null : notCovered,
  thirdAdultLeftOut: false,
});

describe("returnCoverage: one or two adults on one return", () => {
  it("two people with pay on a one-person status file two returns", () => {
    const couple = [primary(1985), person(1987)];
    for (const status of ["Single", "HOH", "QSS"] as const)
      expect(returnCoverage(status, couple, YEAR)).toEqual(not("twoReturns"));
    expect(returnCoverage("MFJ", couple, YEAR)).toEqual(covered);
  });

  it("one person's pay fits on one return, whoever else is listed", () => {
    const oneEarner = [primary(1985), person(1987, false)];
    expect(returnCoverage("Single", oneEarner, YEAR)).toEqual(covered);
    expect(returnCoverage("HOH", [primary(1985)], YEAR)).toEqual(covered);
  });

  it("a couple with a parent or an 18-year-old at home: covered, unless that person has pay", () => {
    // Listed first too: the couple is the primary person and whoever is nearest their age.
    for (const born of [1955, 2008]) {
      const listed = (hasPay: boolean) => [
        person(born, hasPay),
        primary(1985),
        person(1987, false),
      ];
      expect(returnCoverage("MFJ", listed(false), YEAR)).toEqual(withoutThird);
      expect(returnCoverage("MFJ", listed(true), YEAR)).toEqual(
        not("thirdAdultWithPay"),
      );
    }
  });

  it("two unmarried earners stay not covered with a parent listed", () => {
    const three = [primary(1985), person(1987), person(1955, false)];
    expect(returnCoverage("Single", three, YEAR)).toEqual(not("twoReturns"));
  });

  it("two retired partners who aren't married: only the Projection says so", () => {
    const retired = [primary(1957, false), person(1959, false)];
    expect(returnCoverage("Single", retired, YEAR)).toEqual({
      ...covered,
      projection: "twoRetired",
    });
    expect(returnCoverage("MFJ", retired, YEAR)).toEqual(covered);
    // A retired grandparent and a child aren't two returns.
    const withChild = [primary(1957, false), person(2012, false)];
    expect(returnCoverage("HOH", withChild, YEAR)).toEqual(covered);
  });

  it("a child listed as a person is no adult until the year they turn 18", () => {
    const couple = [primary(1985), person(1987)];
    const with17 = [...couple, person(2009)];
    expect(returnCoverage("MFJ", with17, YEAR)).toEqual(covered);
    expect(returnCoverage("MFJ", with17, YEAR + 1)).toEqual(
      not("thirdAdultWithPay"),
    );
    // A teenager's summer job doesn't make a single parent two earners.
    const parentAndTeen = [primary(1985), person(2010)];
    expect(returnCoverage("HOH", parentAndTeen, YEAR)).toEqual(covered);
  });

  it("with no status set there is no return to work out, whoever is listed", () => {
    const one = [primary(1985)];
    const two = [...one, person(1987, false)];
    for (const people of [one, two, [...two, person(1955, false)]])
      expect(returnCoverage(null, people, YEAR)).toEqual(not("noFilingStatus"));
    // Nobody entered yet: nothing to ask about.
    expect(returnCoverage(null, [], YEAR)).toEqual(covered);
  });
});
