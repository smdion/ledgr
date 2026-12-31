/**
 * A January 1 check paid the December before (jobs.firstCheckEarlyYear): that year has one check
 * fewer and the year before one more, in every count. Made-up jobs; the days are read off a
 * calendar: January 1 is a Thursday in 2026 and a Friday in 2027.
 */
import { describe, expect, it } from "vitest";
import { payCalendarDayOf, utcDayOf } from "@/lib/utils/date";
import {
  checksPaidYtd,
  countPeriodsElapsed,
  findNextPayDate,
  paydaysInYear,
  weeklyPaydaysInYear,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import { getExtraPaycheckMonthKeys } from "@/lib/pure/paycheck/extra-paycheck-months";
import { jobChecksLeft } from "@/lib/pure/paycheck/job-last-check";
import {
  isAnswered,
  saysPaidEarly,
  yearPaycheckCount,
} from "@/lib/pure/paycheck/year-paycheck-count";
import { calendarFrom } from "../../helpers/pay-calendar";

const THURSDAYS = "2026-01-01";
const FRIDAYS = "2027-01-01";

const days = (
  payPeriod: string,
  payday: string,
  year: number,
  early: number | null,
) => paydaysInYear(payPeriod, calendarFrom(payday, early), year).map(utcDayOf);

describe("paid every two weeks, the January 1, 2026 check paid in December 2025", () => {
  it("2026 has 26 checks from January 15, and 2025 gains one on December 31", () => {
    const year = days("biweekly", THURSDAYS, 2026, 2026);
    expect(year).toHaveLength(26);
    expect([year[0], year.at(-1)]).toEqual(["2026-01-15", "2026-12-31"]);
    const before = days("biweekly", THURSDAYS, 2025, 2026);
    // On the calendar 2025 has 26: January 2 to December 18.
    expect(before).toHaveLength(27);
    expect(before.slice(-2)).toEqual(["2025-12-18", "2025-12-31"]);
  });

  it("no pick, a pick for another year, or one the calendar no longer has: the calendar's 27", () => {
    expect(days("biweekly", THURSDAYS, 2026, null)).toHaveLength(27);
    expect(days("biweekly", THURSDAYS, 2026, 2027)).toHaveLength(27);
    // A known payday since moved by a week: no payday on January 1 to pay early.
    expect(days("biweekly", "2026-01-08", 2026, 2026)).toEqual(
      days("biweekly", "2026-01-08", 2026, null),
    );
    // Later years stay on the calendar.
    expect(days("biweekly", THURSDAYS, 2027, 2026)).toEqual(
      days("biweekly", THURSDAYS, 2027, null),
    );
  });

  it("one check fewer is in by any day of the year, and January has no third one", () => {
    const calendar = calendarFrom(THURSDAYS, 2026);
    const by = (day: string) =>
      countPeriodsElapsed(payCalendarDayOf(day), "biweekly", calendar);
    expect(["2026-01-01", "2026-01-14", "2026-01-15"].map(by)).toEqual([
      0, 0, 1,
    ]);
    // By July 1: January 15 to June 18, 12 checks (13 on the calendar).
    expect(by("2026-07-01")).toBe(12);
    expect(by("2026-12-31")).toBe(26);
    const threes = (early: number | null) =>
      getExtraPaycheckMonthKeys(
        calendarFrom(THURSDAYS, early),
        "biweekly",
        "2026-01-01",
        12,
        { startDate: null, endDate: null },
      );
    // The calendar's: January 1, 15, 29; July 2, 16, 30; December 3, 17, 31.
    expect(threes(null)).toEqual(["2026-01-01", "2026-07-01", "2026-12-01"]);
    expect(threes(2026)).toEqual(["2026-07-01", "2026-12-01"]);
  });
});

describe("paid every two weeks, the Friday January 1, 2027 check paid on December 31, 2026", () => {
  it("one pick: 27 checks in 2026 and 26 in 2027", () => {
    const of2026 = days("biweekly", FRIDAYS, 2026, 2027);
    expect(of2026).toHaveLength(27);
    expect(of2026.slice(-2)).toEqual(["2026-12-18", "2026-12-31"]);
    const of2027 = days("biweekly", FRIDAYS, 2027, 2027);
    expect(of2027).toHaveLength(26);
    expect(of2027[0]).toBe("2027-01-15");
  });

  it("the next payday after December 18 is December 31, then January 15", () => {
    const next = (day: string) =>
      findNextPayDate(
        payCalendarDayOf(day),
        "biweekly",
        calendarFrom(FRIDAYS, 2027),
      );
    expect(next("2026-12-18")).toBe("2026-12-31");
    expect(next("2026-12-31")).toBe("2027-01-15");
  });

  it("the early check is the year's last: in by December 31, not by December 30", () => {
    const calendar = calendarFrom(FRIDAYS, 2027);
    const by = (day: string) =>
      countPeriodsElapsed(payCalendarDayOf(day), "biweekly", calendar);
    expect([by("2026-12-30"), by("2026-12-31")]).toEqual([26, 27]);
  });

  it("makes December 2026 a three-check month: December 4, 18 and 31", () => {
    const threes = getExtraPaycheckMonthKeys(
      calendarFrom(FRIDAYS, 2027),
      "biweekly",
      "2026-12-01",
      2,
      { startDate: null, endDate: null },
    );
    expect(threes).toEqual(["2026-12-01"]);
  });
});

describe("paid every week", () => {
  it("53 checks from January 1, 2026: 52 when that one was paid early", () => {
    expect(days("weekly", THURSDAYS, 2026, null)).toHaveLength(53);
    expect(days("weekly", THURSDAYS, 2026, 2026)).toHaveLength(52);
    expect(days("weekly", THURSDAYS, 2025, 2026)).toHaveLength(53);
  });
});

it("the counted years match the listed ones, for each schedule, pick and year", () => {
  for (const payPeriod of ["weekly", "biweekly"])
    for (const payday of [THURSDAYS, FRIDAYS, "2028-01-02"])
      for (const early of [null, 2026, 2027, 2028])
        for (const year of [2025, 2026, 2027, 2028]) {
          const listed = days(payPeriod, payday, year, early).length;
          const calendar = calendarFrom(payday, early);
          expect(weeklyPaydaysInYear(payPeriod, calendar, year)).toBe(listed);
        }
});

describe("a job that starts or ends in the year", () => {
  const calendar = calendarFrom(THURSDAYS, 2026);
  it("one started March 1 counts the same 22 checks either way", () => {
    const paid = (early: number | null) =>
      checksPaidYtd(
        payCalendarDayOf("2026-12-31"),
        "biweekly",
        calendarFrom(THURSDAYS, early),
        "2026-03-01",
      );
    // Less January 1, 15, 29 and February 12, 26 of 27; or the last four of 26.
    expect([paid(null), paid(2026)]).toEqual([22, 22]);
  });

  it("one ending June 30 has 12 checks: 13 on the calendar, less the early one", () => {
    const job = {
      anchorPayDate: THURSDAYS,
      startDate: "2020-01-01",
      endDate: "2026-06-30",
    };
    const total = (firstCheckEarlyYear: number | null) =>
      jobChecksLeft(
        { ...job, firstCheckEarlyYear },
        "biweekly",
        payCalendarDayOf("2026-04-01"),
      ).total;
    expect([total(null), total(2026)]).toEqual([13, 12]);
    expect(calendar.firstCheckEarlyYear).toBe(2026);
  });
});

describe("yearPaycheckCount", () => {
  const job = {
    payPeriod: "biweekly" as const,
    anchorPayDate: THURSDAYS as string | null,
    firstCheckEarlyYear: null as number | null,
    firstCheckOnTimeYear: null as number | null,
    startDate: "2020-01-02",
    endDate: null as string | null,
  };

  it("an unusual year, on the calendar and with its first check paid early", () => {
    expect(yearPaycheckCount(job, 2026)).toEqual({
      year: 2026,
      count: 27,
      usual: 26,
      firstPayday: "2026-01-01",
      lastPayday: "2026-12-31",
      knownPayday: "2026-01-01",
      january: { year: 2026, answered: false },
    });
    expect(
      yearPaycheckCount({ ...job, firstCheckEarlyYear: 2026 }, 2026),
    ).toMatchObject({
      count: 26,
      firstPayday: "2026-01-15",
      january: { year: 2026, answered: true },
    });
  });

  it("the year before a January 1 payday, not marked and marked", () => {
    const fridays = { ...job, anchorPayDate: FRIDAYS };
    expect(yearPaycheckCount(fridays, 2026)).toMatchObject({
      count: 26,
      lastPayday: "2026-12-18",
      january: { year: 2027, answered: false },
    });
    expect(
      yearPaycheckCount({ ...fridays, firstCheckEarlyYear: 2027 }, 2026),
    ).toMatchObject({
      count: 27,
      lastPayday: "2026-12-31",
      january: { year: 2027, answered: true },
    });
  });

  it("paid on its day: answered in both years that ask, and the count stays the calendar's", () => {
    const answered = {
      ...job,
      anchorPayDate: FRIDAYS,
      firstCheckOnTimeYear: 2027,
    };
    expect(yearPaycheckCount(answered, 2026)).toMatchObject({
      count: 26,
      january: { year: 2027, answered: true },
    });
    expect(yearPaycheckCount(answered, 2027)).toMatchObject({
      count: 27,
      january: { year: 2027, answered: true },
    });
  });

  it("another January 1 is asked about again: a later one, or a moved known payday's", () => {
    // Fridays every two weeks from January 1, 2027 next fall on January 1 in 2038.
    const answered = {
      ...job,
      anchorPayDate: FRIDAYS,
      firstCheckOnTimeYear: 2027,
    };
    for (const year of [2037, 2038])
      expect(yearPaycheckCount(answered, year)?.january).toEqual({
        year: 2038,
        answered: false,
      });
    expect(
      yearPaycheckCount({ ...answered, anchorPayDate: THURSDAYS }, 2026)
        ?.january,
    ).toEqual({ year: 2026, answered: false });
  });

  it("isAnswered: only a January 1 check has an answer", () => {
    expect(isAnswered({ january: null })).toBe(false);
    expect(isAnswered({ january: { year: 2027, answered: false } })).toBe(
      false,
    );
    expect(isAnswered({ january: { year: 2027, answered: true } })).toBe(true);
  });

  it("weekly pay, and no known payday: counted from the start date", () => {
    const weekly = { ...job, payPeriod: "weekly" as const };
    expect(yearPaycheckCount(weekly, 2026)).toMatchObject({
      count: 53,
      usual: 52,
    });
    // Thursday January 2, 2020 is on the same calendar as January 1, 2026.
    expect(
      yearPaycheckCount({ ...weekly, anchorPayDate: null }, 2026),
    ).toMatchObject({ count: 53, knownPayday: null });
  });

  it("a leap year from January 2 has 27 and no January 1 check to ask about", () => {
    const sundays = { ...job, anchorPayDate: "2028-01-02" };
    expect(yearPaycheckCount(sundays, 2028)).toMatchObject({
      count: 27,
      january: null,
    });
  });

  it("nothing to say: a usual year, pay by the month, or a job not held all year", () => {
    expect(yearPaycheckCount(job, 2027)).toBeNull();
    expect(
      yearPaycheckCount({ ...job, payPeriod: "semimonthly" }, 2026),
    ).toBeNull();
    expect(yearPaycheckCount({ ...job, payPeriod: null }, 2026)).toBeNull();
    expect(
      yearPaycheckCount({ ...job, startDate: "2026-01-01" }, 2026),
    ).toBeNull();
    expect(
      yearPaycheckCount({ ...job, endDate: "2026-06-30" }, 2026),
    ).toBeNull();
  });

  it("a picked count says whether the January 1 check was early, in either year", () => {
    const of2026 = { year: 2026, usual: 26 };
    const says = (january: number, count: number) =>
      saysPaidEarly(of2026, { year: january }, count);
    expect([says(2026, 26), says(2026, 27)]).toEqual([true, false]);
    expect([says(2027, 26), says(2027, 27)]).toEqual([false, true]);
  });
});
