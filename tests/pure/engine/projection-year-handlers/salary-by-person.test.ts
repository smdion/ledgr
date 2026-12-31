/** Whose salary a working year's is (salaryByPersonOf). */
import { describe, it, expect } from "vitest";
import { salaryByPersonOf } from "@/lib/pure/engine/projection-year-handlers/salary-by-person";

describe("salaryByPersonOf", () => {
  it("states each earner's salary, to the cent", () => {
    const own = new Map([
      [1, 90000.004],
      [2, 60000],
    ]);
    expect(salaryByPersonOf(own)).toEqual({ 1: 90000, 2: 60000 });
  });
});
