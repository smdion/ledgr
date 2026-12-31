/** The day a tax year is read on: which jobs are held then, and which checks are paid. */
import { describe, expect, it } from "vitest";
import {
  isEndedYearsLastDay,
  yearReadOn,
} from "@/lib/pure/paycheck/year-read-on";
import { payCalendarDayOf } from "@/lib/utils/date";

describe("yearReadOn, on November 1, 2026", () => {
  const today = payCalendarDayOf("2026-11-01");

  it("this year is read today", () => {
    expect(yearReadOn(today, 2026)).toEqual({
      day: today,
      isAhead: false,
      hasEnded: false,
      nextCheckAfter: today,
    });
  });

  it("next year is read on its first day, with no check paid, a January 1 one included", () => {
    expect(yearReadOn(today, 2027)).toEqual({
      day: payCalendarDayOf("2027-01-01"),
      isAhead: true,
      hasEnded: false,
      nextCheckAfter: payCalendarDayOf("2026-12-31"),
    });
  });

  it("last year is read on its last day, with every check paid", () => {
    expect(yearReadOn(today, 2025)).toEqual({
      day: payCalendarDayOf("2025-12-31"),
      isAhead: false,
      hasEnded: true,
      nextCheckAfter: today,
    });
  });
});

it("on December 31 the year hasn't ended; on January 1 the one before has", () => {
  const hasEnded = (today: string) =>
    yearReadOn(payCalendarDayOf(today), 2026).hasEnded;
  expect(hasEnded("2026-12-31")).toBe(false);
  expect(hasEnded("2027-01-01")).toBe(true);
});

it("a December 31 snapshot is an ended year's from January 1 on, and no other day's is", () => {
  expect(isEndedYearsLastDay("2026-12-31", "2026-12-31")).toBe(false);
  expect(isEndedYearsLastDay("2026-12-31", "2027-01-01")).toBe(true);
  expect(isEndedYearsLastDay("2026-12-30", "2027-01-01")).toBe(false);
});
