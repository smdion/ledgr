import { describe, it, expect } from "vitest";
import {
  annualRaiseLabel,
  peopleShown,
} from "@/lib/pure/household/raise-rates";

const people = [
  { personId: 1, name: "Ann", salaryAnnualIncrease: "0.04" },
  { personId: 2, name: "Bo", salaryAnnualIncrease: "0.02" },
];

describe("the people shown", () => {
  it("is everyone, or only the filtered person", () => {
    expect(peopleShown(people, "all")).toEqual(people);
    expect(peopleShown(people, 2)).toEqual([people[1]]);
    expect(peopleShown(undefined, 2)).toBeUndefined();
  });

  it("labels one shown person by their own rate, never the household's", () => {
    expect(annualRaiseLabel(0.04, peopleShown(people, 2))).toBe("2.0%");
  });
});

describe("annualRaiseLabel", () => {
  it("one rate when there's one person or the rates match", () => {
    expect(annualRaiseLabel(0.03)).toBe("3.0%");
    expect(
      annualRaiseLabel(0.03, [
        { name: "Ann", salaryAnnualIncrease: "0.03" },
        { name: "Bo", salaryAnnualIncrease: "0.03" },
      ]),
    ).toBe("3.0%");
  });

  it("each person's rate when they differ", () => {
    expect(
      annualRaiseLabel(0.1, [
        { name: "Ann", salaryAnnualIncrease: "0.1" },
        { name: "Bo", salaryAnnualIncrease: 0 },
      ]),
    ).toBe("Ann 10.0%, Bo 0.0%");
  });

  it("no raise typed reads as following inflation, for the household and per person", () => {
    expect(annualRaiseLabel(null)).toBe("Follow inflation");
    expect(
      annualRaiseLabel(null, [
        { name: "Ann", salaryAnnualIncrease: null },
        { name: "Bo", salaryAnnualIncrease: "0.03" },
      ]),
    ).toBe("Ann follows inflation, Bo 3.0%");
    expect(
      annualRaiseLabel(0.03, [
        { name: "Ann", salaryAnnualIncrease: "0.03" },
        { name: "Bo", salaryAnnualIncrease: null },
      ]),
    ).toBe("Ann 3.0%, Bo follows inflation");
  });
});
