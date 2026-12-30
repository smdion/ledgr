/** The year's paydays and the salary divisor (PAY-22): a 27 or 53 payday
 *  year counts every real payday, walked from a known one. */
import { afterEach, describe, expect, it } from "vitest";
import { payCalendarDayOf } from "@/lib/utils/date";
import { periodsBeforeStart } from "@/lib/pure/paycheck/pay-periods-in-year";
import {
  checksPerYearLabel,
  salaryDivisor,
  yearPaydays,
} from "@/lib/pure/paycheck/year-paydays";
import { jobChecksThisYear } from "@/lib/pure/paycheck/job-last-check";
import type { PaycheckInput } from "@/lib/pure/paycheck/paycheck.types";
import { calendarFrom } from "../../helpers/pay-calendar";

const at = (
  payPeriod: PaycheckInput["payPeriod"],
  anchor: string,
  asOf = "2026-08-14T12:00:00Z",
  early: number | null = null,
) => ({
  payPeriod,
  payCalendar: calendarFrom(anchor, early),
  asOfDate: payCalendarDayOf(asOf),
});

describe("yearPaydays", () => {
  it("biweekly from Thursday January 1, 2026: 27 paydays (the last December 31)", () => {
    expect(yearPaydays(at("biweekly", "2026-01-01"))).toBe(27);
    // The same calendar from a later payday, and from one in the year before.
    expect(yearPaydays(at("biweekly", "2026-07-02"))).toBe(27);
    expect(yearPaydays(at("biweekly", "2025-12-18"))).toBe(27);
  });

  it("biweekly from Friday January 2, 2026: 26 (the 27th falls on January 1, 2027)", () => {
    expect(yearPaydays(at("biweekly", "2026-01-02"))).toBe(26);
  });

  it("the year is the as-of date's: the January 1 calendar has 26 in 2027", () => {
    expect(
      yearPaydays(at("biweekly", "2026-01-01", "2027-03-01T12:00:00Z")),
    ).toBe(26);
  });

  it("a leap year: January 2, 2028's calendar reaches December 31 (27)", () => {
    expect(
      yearPaydays(at("biweekly", "2028-01-02", "2028-03-01T12:00:00Z")),
    ).toBe(27);
  });

  it("weekly: 53 from Thursday January 1, 2026, else 52", () => {
    expect(yearPaydays(at("weekly", "2026-01-01"))).toBe(53);
    expect(yearPaydays(at("weekly", "2026-01-02"))).toBe(52);
  });

  it("semimonthly and monthly keep their periods", () => {
    expect(yearPaydays(at("semimonthly", "2026-01-01"))).toBe(24);
    expect(yearPaydays(at("monthly", "2026-01-01"))).toBe(12);
  });
});

describe("a job's checks this year", () => {
  it("27 paydays: 27 checks, or the ones after its start", () => {
    const input = {
      ...at("biweekly", "2026-01-01"),
      startDate: new Date("2020-01-01"),
      endDate: null,
    };
    expect(jobChecksThisYear(input).total).toBe(27);
    // From Sunday March 1: Jan 1, 15, 29, Feb 12 and 26 were before it.
    const fromMarch = { ...input, startDate: new Date("2026-03-01") };
    expect(jobChecksThisYear(fromMarch).total).toBe(22);
  });
});

describe("salaryDivisor", () => {
  const year27 = at("biweekly", "2026-01-01");
  it("absent or pay_periods: the pay schedule's periods (26)", () => {
    expect(salaryDivisor(year27)).toBe(26);
    expect(salaryDivisor({ ...year27, salaryDivisor: "pay_periods" })).toBe(26);
  });
  it("paydays: the year's paydays (27)", () => {
    expect(salaryDivisor({ ...year27, salaryDivisor: "paydays" })).toBe(27);
  });
});

describe("checksPerYearLabel", () => {
  it("names the year's checks and the divisor only when they differ", () => {
    const biweekly = { payPeriod: "biweekly" };
    const byPaydays = { ...biweekly, salaryDivisor: "paydays" as const };
    expect(checksPerYearLabel(26, biweekly, false)).toBe("26 checks/yr");
    expect(checksPerYearLabel(27, biweekly, false)).toBe(
      "27 checks this year (salary ÷ 26 each)",
    );
    expect(checksPerYearLabel(27, byPaydays, false)).toBe(
      "27 checks this year (salary ÷ 27 each)",
    );
  });

  it("leaves the count to the note beside it", () => {
    const biweekly = { payPeriod: "biweekly" };
    const byPaydays = { ...biweekly, salaryDivisor: "paydays" as const };
    expect(checksPerYearLabel(27, biweekly, true)).toBe("salary ÷ 26 each");
    expect(checksPerYearLabel(27, byPaydays, true)).toBe("salary ÷ 27 each");
  });
});

describe("the pay calendar's UTC days in every zone (UTC−12 to UTC+14)", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    process.env.TZ = zone;
  });
  it.each([
    "Etc/GMT+12",
    "America/Chicago",
    "UTC",
    "Asia/Tokyo",
    "Pacific/Kiritimati",
  ])(
    "Dec 31's payday and the day before a start keep their days (%s)",
    (tz) => {
      process.env.TZ = tz;
      const asOfDate = payCalendarDayOf("2026-08-14");
      // Biweekly from Thursday January 1, 2026: the 27th payday is December 31.
      const payCalendar = calendarFrom("2026-01-01");
      expect(
        yearPaydays({ payPeriod: "biweekly", payCalendar, asOfDate }),
      ).toBe(27);
      // A start on payday March 12: the 5 paydays before it, not 6 or 4.
      expect(
        periodsBeforeStart(asOfDate, "biweekly", payCalendar, "2026-03-12"),
      ).toBe(5);
      // That January 1 check paid early: December 31 still counts, one payday fewer.
      const early = calendarFrom("2026-01-01", 2026);
      expect(
        yearPaydays({ payPeriod: "biweekly", payCalendar: early, asOfDate }),
      ).toBe(26);
    },
  );
});
