import { describe, it, expect, vi } from "vitest";
import {
  easternDay,
  marketHolidays,
  isTradingDay,
  reportCalendarDay,
  tradingDayOnOrBefore,
  valuationDateFor,
} from "@/lib/pure/investments/market-calendar";

describe("marketHolidays", () => {
  it("matches the published NYSE 2025 schedule", () => {
    expect([...marketHolidays(2025)].sort()).toEqual([
      "2025-01-01",
      "2025-01-20",
      "2025-02-17",
      "2025-04-18",
      "2025-05-26",
      "2025-06-19",
      "2025-07-04",
      "2025-09-01",
      "2025-11-27",
      "2025-12-25",
    ]);
  });

  it("observes weekend holidays on the nearest weekday", () => {
    // 2026: Independence Day is a Saturday → observed Friday Jul 3.
    expect(marketHolidays(2026).has("2026-07-03")).toBe(true);
    // 2022: Christmas is a Sunday → observed Monday Dec 26.
    expect(marketHolidays(2022).has("2022-12-26")).toBe(true);
  });

  it("does not observe a Saturday New Year's Day on the prior Friday", () => {
    // 2022-01-01 was a Saturday; NYSE was open Friday 2021-12-31.
    expect(marketHolidays(2021).has("2021-12-31")).toBe(false);
    expect(marketHolidays(2022).has("2021-12-31")).toBe(false);
  });

  it("only includes Juneteenth from 2022", () => {
    expect(marketHolidays(2021).has("2021-06-18")).toBe(false);
    expect(marketHolidays(2022).has("2022-06-20")).toBe(true);
  });
});

describe("tradingDayOnOrBefore", () => {
  it("keeps a trading day and rolls weekends and holidays back", () => {
    expect(tradingDayOnOrBefore("2026-10-09")).toBe("2026-10-09"); // Friday
    expect(tradingDayOnOrBefore("2026-10-11")).toBe("2026-10-09"); // Sunday
    expect(tradingDayOnOrBefore("2025-11-27")).toBe("2025-11-26"); // Thanksgiving
    expect(isTradingDay("2026-04-03")).toBe(false); // Good Friday 2026
  });
});

describe("reportCalendarDay and easternDay", () => {
  // Eastern is UTC-5, and UTC-4 from 07:00Z on Mar 8 to 06:00Z on Nov 1, 2026
  // (15 U.S.C. 260a: second Sunday of March, first Sunday of November, 2 am).
  it.each([
    // The 4 pm close, on each side of both changes.
    ["2026-03-06T20:59:00Z", "2026-03-05", "2026-03-06"],
    ["2026-03-06T21:00:00Z", "2026-03-06", "2026-03-06"],
    ["2026-03-09T19:59:00Z", "2026-03-08", "2026-03-09"],
    ["2026-03-09T20:00:00Z", "2026-03-09", "2026-03-09"],
    ["2026-10-30T19:59:00Z", "2026-10-29", "2026-10-30"],
    ["2026-10-30T20:00:00Z", "2026-10-30", "2026-10-30"],
    ["2026-11-02T20:59:00Z", "2026-11-01", "2026-11-02"],
    ["2026-11-02T21:00:00Z", "2026-11-02", "2026-11-02"],
    // Midnight: the day turns, the close it covers doesn't.
    ["2026-03-08T04:59:00Z", "2026-03-07", "2026-03-07"],
    ["2026-03-08T05:00:00Z", "2026-03-07", "2026-03-08"],
    ["2026-03-09T03:59:00Z", "2026-03-08", "2026-03-08"],
    ["2026-03-09T04:00:00Z", "2026-03-08", "2026-03-09"],
    ["2026-11-01T03:59:00Z", "2026-10-31", "2026-10-31"],
    ["2026-11-01T04:00:00Z", "2026-10-31", "2026-11-01"],
    ["2026-11-02T04:59:00Z", "2026-11-01", "2026-11-01"],
    ["2026-11-02T05:00:00Z", "2026-11-01", "2026-11-02"],
    // 1:30 am, before and after the clock goes back.
    ["2026-11-01T05:30:00Z", "2026-10-31", "2026-11-01"],
    ["2026-11-01T06:30:00Z", "2026-10-31", "2026-11-01"],
    // A year's end.
    ["2026-01-01T04:59:00Z", "2025-12-31", "2025-12-31"],
    ["2026-01-01T05:00:00Z", "2025-12-31", "2026-01-01"],
  ])("%s covers %s, on Eastern day %s", (at, covers, day) => {
    expect(reportCalendarDay(new Date(at))).toBe(covers);
    expect(easternDay(new Date(at))).toBe(day);
  });

  it("builds no formatter for each date", () => {
    const built = vi.spyOn(Intl, "DateTimeFormat");
    reportCalendarDay(new Date("2026-03-09T20:00:00Z"));
    easternDay(new Date("2026-03-09T20:00:00Z"));
    expect(built).not.toHaveBeenCalled();
    built.mockRestore();
  });
});

describe("valuationDateFor", () => {
  it("maps an overnight report to the previous session's close", () => {
    // Saturday 08:09 UTC = Saturday 04:09 ET → Friday's close.
    expect(valuationDateFor(new Date("2026-10-10T08:09:11Z"))).toBe(
      "2026-10-09",
    );
    // Tuesday 07:00 UTC = Tuesday 03:00 ET → Monday's close.
    expect(valuationDateFor(new Date("2026-10-13T07:00:00Z"))).toBe(
      "2026-10-12",
    );
  });

  it("uses the same day once the market has closed", () => {
    // Monday 21:30 UTC = 17:30 ET (EDT) → Monday's close.
    expect(valuationDateFor(new Date("2026-10-12T21:30:00Z"))).toBe(
      "2026-10-12",
    );
  });

  it("rolls back over a holiday weekend", () => {
    // Tuesday after Labor Day 2026 (Sep 7), early morning → Friday Sep 4.
    expect(valuationDateFor(new Date("2026-09-08T08:00:00Z"))).toBe(
      "2026-09-04",
    );
  });
});
