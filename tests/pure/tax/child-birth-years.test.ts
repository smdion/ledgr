import { describe, expect, it } from "vitest";
import {
  childBirthYearsText,
  parseChildBirthYears,
} from "@/lib/pure/tax/child-birth-years";
import { childBirthYearsSetting } from "@/lib/pure/tax/child-birth-years.schema";

describe("children's birth years as typed", () => {
  it("reads years apart by commas or spaces", () => {
    expect(parseChildBirthYears("2014, 2017")).toEqual([2014, 2017]);
    expect(parseChildBirthYears(" 2014 2017 ")).toEqual([2014, 2017]);
  });

  it("tells no children from not entered", () => {
    expect(parseChildBirthYears("none")).toEqual([]);
    expect(parseChildBirthYears("  ")).toBeNull();
  });

  it("refuses anything else", () => {
    for (const text of ["14, 17", "2014 and 2017", "12 years", "3014"])
      expect(parseChildBirthYears(text)).toBeUndefined();
  });

  it("shows what was typed", () => {
    for (const years of [[2014, 2017], [], null])
      expect(parseChildBirthYears(childBirthYearsText(years))).toEqual(years);
  });
});

describe("children's birth years as stored", () => {
  const stored = (value: unknown) =>
    childBirthYearsSetting([{ key: "child_birth_years", value }]);

  it("reads a list, and an empty one as no children", () => {
    expect(stored([2014, 2017])).toEqual([2014, 2017]);
    expect(stored([])).toEqual([]);
  });

  it("reads no setting as not entered", () => {
    expect(childBirthYearsSetting([])).toBeNull();
  });
});
