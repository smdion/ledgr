/** A full year at today's rate: the jobs held today, all year, on their own paydays. */
import { describe, expect, it } from "vitest";
import { fullYearJobs } from "@/lib/pure/paycheck/full-year-jobs";
import {
  payCalendarOf,
  paydaysInYear,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import type { CapJob } from "@/lib/pure/contributions/job-year-pay";
import { payCalendarDayOf } from "@/lib/utils/date";

const job = (own: Partial<CapJob>): CapJob => ({
  id: 1,
  personId: 1,
  isSpeculative: false,
  startDate: "2020-01-01",
  endDate: null,
  payPeriod: "biweekly",
  anchorPayDate: null,
  firstCheckEarlyYear: null,
  bonusMonth: null,
  bonusDayOfMonth: null,
  ...own,
});
const today = payCalendarDayOf("2026-11-01");

describe("fullYearJobs, on November 1, 2026", () => {
  it("keeps the jobs held today, from January 1 to December 31", () => {
    const jobs = [
      job({ id: 1, endDate: "2026-06-30" }),
      job({ id: 2, startDate: "2026-07-01", endDate: "2026-12-15" }),
      job({ id: 3, startDate: "2027-01-05" }),
    ];
    expect(
      fullYearJobs(jobs, today).map((j) => [j.id, j.startDate, j.endDate]),
    ).toEqual([[2, "2026-01-01", null]]);
  });

  it("leaves an earlier start alone", () => {
    expect(fullYearJobs([job({})], today)[0]!.startDate).toBe("2020-01-01");
  });

  it("counts a job paid every other week with no known payday from the day it started", () => {
    // Started Thursday July 9: every other Thursday, so January 8 and not January 1.
    const [full] = fullYearJobs([job({ startDate: "2026-07-09" })], today);
    const paydays = paydaysInYear("biweekly", payCalendarOf(full!), 2026);
    expect(paydays).toHaveLength(26);
    expect(paydays[0]!.toISOString().slice(0, 10)).toBe("2026-01-08");
  });
});
