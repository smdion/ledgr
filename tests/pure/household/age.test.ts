import { describe, it, expect } from "vitest";
import {
  ageInYearOf,
  ageOnDate,
  countReachingAgeRule,
  householdAverageAge,
  reachesAgeRule,
} from "@/lib/pure/household/age";

describe("reachesAgeRule (age at Dec 31)", () => {
  it.each([
    // The half-year birthday falls in July of the year of 59.
    { born: "January 1967", month: 1 },
    // It falls in June of the year of 60.
    { born: "December 1967", month: 12 },
  ])("59½ from the year of 60, born $born", ({ month }) => {
    expect(reachesAgeRule(1967, "penaltyFree", 2026, month)).toBe(false);
    expect(reachesAgeRule(1967, "penaltyFree", 2027, month)).toBe(true);
  });

  it("QCD from the year the person reaches 70½, by birth month", () => {
    // Born June 1956: 70½ in December 2026. Born July 1956: January 2027.
    expect(reachesAgeRule(1956, "qcd", 2026, 6)).toBe(true);
    expect(reachesAgeRule(1956, "qcd", 2026, 7)).toBe(false);
    expect(reachesAgeRule(1956, "qcd", 2027, 12)).toBe(true);
    expect(reachesAgeRule(1957, "qcd", 2026, 1)).toBe(false);
  });

  it("QCD refuses a person with no birth month", () => {
    expect(() => reachesAgeRule(1956, "qcd", 2026)).toThrow(/birth month/);
  });

  it("a return's 65+ deductions from the year the person turns 65", () => {
    // Ledgr reads the birth year; tax/D6 (a January 1 birthday) waits on
    // the full date.
    expect(reachesAgeRule(1962, "taxAge65", 2026)).toBe(false);
    expect(reachesAgeRule(1961, "taxAge65", 2026)).toBe(true);
  });
});

describe("countReachingAgeRule", () => {
  it("counts each person from their birth year", () => {
    expect(countReachingAgeRule([1958, 1963], 68, "taxAge65", 2026)).toBe(1);
    expect(countReachingAgeRule([1958, 1960], 0, "taxAge65", 2026)).toBe(2);
  });

  it("without birth years, the representative age stands for one person", () => {
    expect(countReachingAgeRule(undefined, 65, "taxAge65", 2026)).toBe(1);
    expect(countReachingAgeRule([], 64, "taxAge65", 2026)).toBe(0);
  });
});

describe("ageInYearOf", () => {
  it("is the year minus the stored birth year", () => {
    expect(ageInYearOf("1980-12-31", 2026)).toBe(46);
    expect(ageInYearOf("1980-01-01", 2026)).toBe(46);
  });
});

describe("householdAverageAge", () => {
  it("averages each person's year minus birth year", () => {
    const people = [
      { dateOfBirth: "1980-06-15" },
      { dateOfBirth: "1985-01-01" },
    ];
    expect(householdAverageAge(people, 2025)).toBe(42.5);
  });

  it("is 0 with no people", () => {
    expect(householdAverageAge([], 2025)).toBe(0);
  });
});

describe("ageOnDate", () => {
  it("counts the birthday once it has passed", () => {
    expect(ageOnDate("1980-06-15", new Date(2026, 5, 20))).toBe(46);
    expect(ageOnDate("1980-06-15", new Date(2026, 5, 10))).toBe(45);
  });

  it("reads the stored date as a local calendar day in any time zone", () => {
    // Born 1960-01-01: 66 on Dec 31 2026, 67 on Jan 1 2027 (`pnpm test:tz`
    // runs this west of UTC, where a UTC-midnight parse read 67 a day early).
    expect(ageOnDate("1960-01-01", new Date(2026, 11, 31))).toBe(66);
    expect(ageOnDate("1960-01-01", new Date(2027, 0, 1))).toBe(67);
  });
});
