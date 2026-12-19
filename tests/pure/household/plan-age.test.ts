/** A plan age as its calendar year. */
import { describe, it, expect } from "vitest";
import { yearOfPlanAge } from "@/lib/pure/household/plan-age";

const first = { year: 2030, age: 40 };

describe("plan age", () => {
  it("counts years from the plan's first row", () => {
    expect(yearOfPlanAge(first, 40)).toBe(2030);
    expect(yearOfPlanAge(first, 55)).toBe(2045);
  });
});
