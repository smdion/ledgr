/** A plan-wide year with every person's age, as every surface writes it. */
import { describe, it, expect } from "vitest";
import { planYear } from "@/lib/utils/plan-year";

const people = [
  { name: "Alex", birthYear: 1987 },
  { name: "Sam", birthYear: 1991 },
];

describe("planYear", () => {
  it("gives everyone's age in a year, each by name, and writes it", () => {
    expect(planYear(2033, people)).toEqual({
      year: 2033,
      ages: [
        { person: "Alex", age: 46 },
        { person: "Sam", age: 42 },
      ],
      label: "2033 (Alex 46, Sam 42)",
    });
  });

  it("writes one person's age, or the year alone with no one", () => {
    expect(planYear(2033, people.slice(0, 1)).label).toBe("2033 (Alex 46)");
    expect(planYear(2033, [])).toEqual({ year: 2033, ages: [], label: "2033" });
  });
});
