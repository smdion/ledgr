import { describe, expect, it } from "vitest";
import {
  medicareShareOfYear,
  medicareStartMonth,
} from "@/lib/pure/household/medicare";

describe("medicareShareOfYear: from the month someone turns 65", () => {
  it.each([
    // Born June 1961: 65 in June 2026, so June–December.
    [6, 2025, 0],
    [6, 2026, 7 / 12],
    [6, 2027, 1],
    [1, 2026, 1],
    [12, 2026, 1 / 12],
  ])("born in month %i of 1961, %i: %d", (birthMonth, year, share) => {
    expect(medicareShareOfYear({ birthYear: 1961, birthMonth }, year)).toBe(
      share,
    );
  });
});

describe("a month entered for someone's Medicare", () => {
  const born = { birthYear: 1961, birthMonth: 6 };

  it("is when it starts; none entered is the month they turn 65", () => {
    expect(medicareStartMonth({ ...born, medicareStart: "2028-03" })).toEqual({
      year: 2028,
      month: 3,
    });
    expect(medicareStartMonth({ ...born, medicareStart: null })).toEqual({
      year: 2026,
      month: 6,
    });
  });

  it("the surcharge's months follow it: March 2028 on is 10 months of 2028, none of 2027", () => {
    const later = { ...born, medicareStart: "2028-03" };
    expect(medicareShareOfYear(later, 2027)).toBe(0);
    expect(medicareShareOfYear(later, 2028)).toBeCloseTo(10 / 12, 12);
  });
});
