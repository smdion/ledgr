/** A plan age as its calendar year, and whose age it is. */
import { describe, it, expect } from "vitest";
import { planAgeLabel, yearOfPlanAge } from "@/lib/pure/household/plan-age";

const first = { year: 2030, age: 40 };

describe("plan age", () => {
  it("counts years from the plan's first row", () => {
    expect(yearOfPlanAge(first, 40)).toBe(2030);
    expect(yearOfPlanAge(first, 55)).toBe(2045);
  });

  it("names whose age it is, or gives the year alone", () => {
    expect(planAgeLabel(first, "Alex", 48)).toBe("2038 (Alex, 48)");
    expect(planAgeLabel(first, undefined, 48)).toBe("2038");
  });
});
