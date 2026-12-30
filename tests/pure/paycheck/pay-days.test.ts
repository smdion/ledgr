/**
 * The days a job pays on follow "A known payday".
 *
 * Single, $120,000, $5,000 on the 15th and the last day of each month, with January 31, 2026
 * typed as a known payday. By June 20 that is 11 checks (June 15 is the latest, June 30 the
 * next), $55,000, not the 12 a 1st-and-15th schedule counts.
 */
import { describe, expect, it } from "vitest";
import type { PayPeriod } from "@/lib/config/enum-values";
import {
  payCalendarOf,
  buildPayFrequencyLabel,
  checksPaidYtd,
  countPeriodsElapsed,
  findNextPayDate,
  paydaysInYear,
  periodsBeforeStart,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import { bonusPayday } from "@/lib/pure/paycheck/bonus-check";
import { payCalendarDayOf, utcDayOf } from "@/lib/utils/date";

const calendarOf = (
  payPeriod: PayPeriod,
  known: string | null,
  startDate = "2020-03-09",
) =>
  payCalendarOf({
    payPeriod,
    anchorPayDate: known,
    startDate,
    firstCheckEarlyYear: null,
  });

/** The paydays of January, February and April 2026. */
const days = (payPeriod: PayPeriod, known: string | null) =>
  paydaysInYear(payPeriod, calendarOf(payPeriod, known), 2026)
    .map(utcDayOf)
    .filter((d) => ["01", "02", "04"].includes(d.slice(5, 7)))
    .map((d) => d.slice(5));

describe("twice-a-month pay", () => {
  it.each([
    [null, ["01-01", "01-15", "02-01", "02-15", "04-01", "04-15"]],
    ["2026-01-15", ["01-01", "01-15", "02-01", "02-15", "04-01", "04-15"]],
    ["2026-01-31", ["01-15", "01-31", "02-15", "02-28", "04-15", "04-30"]],
    // Any month's last day means the last day.
    ["2025-02-28", ["01-15", "01-31", "02-15", "02-28", "04-15", "04-30"]],
    ["2026-01-05", ["01-05", "01-20", "02-05", "02-20", "04-05", "04-20"]],
    ["2026-01-20", ["01-05", "01-20", "02-05", "02-20", "04-05", "04-20"]],
  ])("with %s as a known payday", (known, expected) => {
    expect(days("semimonthly", known)).toEqual(expected);
  });

  const lastDay = calendarOf("semimonthly", "2026-01-31");

  it("counts the checks paid on the 15th and the last day", () => {
    const paid = (day: string) =>
      countPeriodsElapsed(payCalendarDayOf(day), "semimonthly", lastDay);
    expect(paid("2026-01-14")).toBe(0);
    expect(paid("2026-06-20")).toBe(11);
    expect(paid("2026-06-30")).toBe(12);
    expect(paid("2026-12-27")).toBe(23);
    expect(paid("2026-12-31")).toBe(24);
  });

  it("names the next payday and the days", () => {
    const next = (day: string) =>
      findNextPayDate(payCalendarDayOf(day), "semimonthly", lastDay);
    expect(next("2026-06-20")).toBe("2026-06-30");
    expect(next("2026-06-30")).toBe("2026-07-15");
    expect(next("2026-12-31")).toBe("2027-01-15");
    expect(buildPayFrequencyLabel("semimonthly", "na", lastDay)).toBe(
      "Semimonthly (15th & last day)",
    );
    const third = calendarOf("semimonthly", "2026-01-03");
    expect(buildPayFrequencyLabel("semimonthly", "na", third)).toBe(
      "Semimonthly (3rd & 18th)",
    );
  });

  it("counts a job's own checks from its start: January 31 is the first after January 16", () => {
    const before = periodsBeforeStart(
      payCalendarDayOf("2026-06-20"),
      "semimonthly",
      lastDay,
      "2026-01-16",
    );
    expect(24 - before).toBe(23);
    expect(
      checksPaidYtd(
        payCalendarDayOf("2026-06-20"),
        "semimonthly",
        lastDay,
        "2026-01-16",
      ),
    ).toBe(10);
  });

  it("pays a bonus dated June 20 on June 30", () => {
    const paid = bonusPayday({
      asOfDate: payCalendarDayOf("2026-01-02"),
      payPeriod: "semimonthly",
      payCalendar: lastDay,
      bonusMonth: 6,
      bonusDayOfMonth: 20,
    });
    expect(utcDayOf(paid!.payday)).toBe("2026-06-30");
    expect(paid!.check).toBe(12);
  });
});

describe("monthly pay", () => {
  it("falls on the known payday's day, or the 1st with none", () => {
    expect(days("monthly", null)).toEqual(["01-01", "02-01", "04-01"]);
    expect(days("monthly", "2026-01-31")).toEqual(["01-31", "02-28", "04-30"]);
    expect(days("monthly", "2026-03-25")).toEqual(["01-25", "02-25", "04-25"]);
  });

  it("paid $6,000 on the last day: 5 checks by June 20, the next on June 30", () => {
    const anchor = calendarOf("monthly", "2026-01-31");
    const june20 = payCalendarDayOf("2026-06-20");
    expect(countPeriodsElapsed(june20, "monthly", anchor)).toBe(5);
    expect(findNextPayDate(june20, "monthly", anchor)).toBe("2026-06-30");
    expect(buildPayFrequencyLabel("monthly", "na", anchor)).toBe(
      "Monthly (last day)",
    );
  });
});

describe("weekly and biweekly pay", () => {
  it("walks from the known payday, or the start date with none", () => {
    const first = (known: string | null) =>
      utcDayOf(
        paydaysInYear(
          "biweekly",
          calendarOf("biweekly", known, "2026-01-09"),
          2026,
        )[0]!,
      );
    expect(first("2026-07-17")).toBe("2026-01-02");
    expect(first(null)).toBe("2026-01-09");
  });
});
