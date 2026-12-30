/** The day a tax year is read on: which jobs are held then, and which checks are paid. */
import { describe, expect, it } from "vitest";
import { yearReadOn } from "@/lib/pure/paycheck/year-read-on";
import { payCalendarDayOf } from "@/lib/utils/date";

describe("yearReadOn, on November 1, 2026", () => {
  const today = payCalendarDayOf("2026-11-01");

  it("this year is read today", () => {
    expect(yearReadOn(today, 2026)).toEqual({
      day: today,
      isAhead: false,
      nextCheckAfter: today,
    });
  });

  it("next year is read on its first day, with no check paid, a January 1 one included", () => {
    expect(yearReadOn(today, 2027)).toEqual({
      day: payCalendarDayOf("2027-01-01"),
      isAhead: true,
      nextCheckAfter: payCalendarDayOf("2026-12-31"),
    });
  });

  it("last year is read on its last day, with every check paid", () => {
    expect(yearReadOn(today, 2025)).toEqual({
      day: payCalendarDayOf("2025-12-31"),
      isAhead: false,
      nextCheckAfter: today,
    });
  });
});
