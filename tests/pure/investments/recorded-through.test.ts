import { describe, expect, it } from "vitest";
import { recordedThrough } from "@/lib/pure/investments/recorded-through";
import { payCalendarDayOf } from "@/lib/utils/date";

const JANUARY_10 = payCalendarDayOf("2027-01-10");

describe("the day this year's recorded money runs to", () => {
  it.each([
    ["the last update, when it is this year's", "2027-01-04", "2027-01-04"],
    ["today, when the last update is last year's", "2026-12-20", "2027-01-10"],
    ["today, with no update yet", null, "2027-01-10"],
  ])("is %s", (_, updated, day) => {
    const update = updated === null ? null : payCalendarDayOf(updated);
    expect(recordedThrough(update, JANUARY_10)).toEqual(payCalendarDayOf(day));
  });
});
