/** Where a job's monthly rows stop (jobChecksLeft's `lastMonth`): 12 × the job's last check over the
 *  year's paydays. And a row's year from its first paid day
 *  (rowYearFromStart). Invented dates only. */
import { describe, expect, it } from "vitest";
import {
  jobChecksLeft,
  rowYearFromStart,
} from "@/lib/pure/paycheck/job-last-check";
import type { PaycheckInput } from "@/lib/pure/paycheck/paycheck.types";
import { payCalendarDayOf } from "@/lib/utils/date";

const AS_OF = payCalendarDayOf("2026-03-07");

const lastMonth = (
  payPeriod: PaycheckInput["payPeriod"],
  endDate: string | null,
  anchorPayDate: string | null = null,
) =>
  jobChecksLeft(
    {
      anchorPayDate,
      firstCheckEarlyYear: null,
      startDate: "2020-01-02",
      endDate,
    },
    payPeriod,
    AS_OF,
  ).lastMonth;

describe("a row's year from the first day it is paid, 27 biweekly paydays from January 1", () => {
  const job = {
    anchorPayDate: "2026-01-01",
    firstCheckEarlyYear: null,
    startDate: "2020-01-02",
    endDate: null,
    payPeriod: "biweekly" as const,
  };
  const share = (startsOn: string | null, covered?: number) =>
    rowYearFromStart(job, AS_OF, 26, startsOn, covered).checksLeft;

  it("a percent of a salary paid over 26 plans 27/26; an amount spread over the 27, all of it", () => {
    expect(share(null, 26)).toBeCloseTo(27 / 26, 10);
    expect(share(null, 27)).toBe(1);
  });

  it("paid from July 1: the 14 checks after June 30's 13", () => {
    expect(share("2026-07-01", 26)).toBeCloseTo(14 / 26, 10);
    expect(share("2026-07-01", 27)).toBeCloseTo(14 / 27, 10);
  });
});

describe("a job's last month", () => {
  it("a job that doesn't end this year runs through December", () => {
    expect(lastMonth("semimonthly", null)).toBe(12);
    expect(lastMonth("semimonthly", "2027-02-10")).toBe(12);
  });

  it("semimonthly, last day Jun 10: 11 of 24 checks (the 1st's is paid, the 15th's isn't)", () => {
    expect(lastMonth("semimonthly", "2026-06-10")).toBe(5.5);
    expect(lastMonth("semimonthly", "2026-06-15")).toBe(6);
    expect(lastMonth("semimonthly", "2026-01-10")).toBe(0.5);
  });

  it("monthly pay: June's check comes on the 1st, so 6 of 12", () => {
    expect(lastMonth("monthly", "2026-06-10")).toBe(6);
  });

  it("biweekly from Friday January 2: the checks through the last day, of 26", () => {
    expect(lastMonth("biweekly", "2026-06-10", "2026-01-02")).toBeCloseTo(
      (12 * 12) / 26,
      10,
    );
    // January's three paydays (2nd, 16th, 30th).
    expect(lastMonth("biweekly", "2026-01-31", "2026-01-02")).toBeCloseTo(
      (12 * 3) / 26,
      10,
    );
  });

  it("a 27-payday year counts all 27", () => {
    // From Thursday January 1, 2026 the 27th payday is December 31, and July 2 is the 14th.
    expect(lastMonth("biweekly", "2026-12-31", "2026-01-01")).toBe(12);
    expect(lastMonth("biweekly", "2026-07-02", "2026-01-01")).toBeCloseTo(
      (12 * 14) / 27,
      10,
    );
  });

  it("weekly from Friday January 2: 23 Fridays by Jun 10, of 52", () => {
    expect(lastMonth("weekly", "2026-06-10", "2026-01-02")).toBeCloseTo(
      (12 * 23) / 52,
      10,
    );
  });
});
