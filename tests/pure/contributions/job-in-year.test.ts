/** Which jobs a tax year holds, and whose checks a contribution's part of it counts. Invented jobs. */
import { describe, expect, it } from "vitest";
import {
  dayOf,
  heldInYear,
  partYearJob,
} from "@/lib/pure/contributions/job-in-year";

const job = (startDate: string, endDate: string | null = null) => ({
  id: 1,
  personId: 7,
  payPeriod: "biweekly" as const,
  anchorPayDate: "2026-01-09",
  startDate,
  endDate,
  isSpeculative: false,
});

describe("heldInYear", () => {
  it("counts a job held on any day of the year, the first and the last included", () => {
    expect(heldInYear(job("2020-01-01", "2026-01-01"), 2026)).toBe(true);
    expect(heldInYear(job("2026-12-31"), 2026)).toBe(true);
    expect(heldInYear(job("2020-01-01", "2025-12-31"), 2026)).toBe(false);
    expect(heldInYear(job("2027-01-01"), 2026)).toBe(false);
  });

  it("never counts a what-if job", () => {
    const whatIf = { ...job("2020-01-01"), isSpeculative: true };
    expect(heldInYear(whatIf, 2026)).toBe(false);
  });
});

describe("partYearJob", () => {
  const row = (jobId: number | null) => ({
    ownership: "individual" as const,
    employerMatchType: null,
    personId: 7,
    jobId,
  });

  it("is the row's job, or its person's for a row with none", () => {
    const now = job("2020-01-01");
    expect(partYearJob(row(1), [now], 2026)).toBe(now);
    expect(partYearJob(row(null), [now], 2026)).toBe(now);
  });

  it("is none for a row with no job whose person's job ends that year", () => {
    const ends = job("2020-01-01", "2026-06-30");
    expect(partYearJob(row(null), [ends], 2026)).toBeUndefined();
    expect(partYearJob(row(1), [ends], 2026)).toBe(ends);
  });
});

it("dayOf is a stored date's calendar day", () => {
  expect(dayOf("2026-06-30T00:00:00.000Z")).toBe("2026-06-30");
});
