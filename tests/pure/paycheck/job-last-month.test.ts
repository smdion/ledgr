/** The month a job's monthly rows stop, in the cap pass's unit: 12 × the job's last check over the
 *  schedule's year of checks. Invented dates only. */
import { describe, expect, it } from "vitest";
import { jobLastMonth } from "@/lib/pure/paycheck/job-last-check";

const AS_OF = new Date("2026-03-07T12:00:00Z");

const ending = (
  endDate: string | null,
  anchorPayDate: string | null = null,
) => ({
  anchorPayDate,
  startDate: "2020-01-02",
  endDate,
});

describe("jobLastMonth", () => {
  it("a job that doesn't end this year runs through December", () => {
    expect(jobLastMonth(ending(null), "semimonthly", AS_OF)).toBe(12);
    expect(jobLastMonth(ending("2027-02-10"), "semimonthly", AS_OF)).toBe(12);
  });

  it("semimonthly, last day Jun 10: 11 of 24 checks (the 1st's is paid, the 15th's isn't)", () => {
    expect(jobLastMonth(ending("2026-06-10"), "semimonthly", AS_OF)).toBe(5.5);
    expect(jobLastMonth(ending("2026-06-15"), "semimonthly", AS_OF)).toBe(6);
    expect(jobLastMonth(ending("2026-01-10"), "semimonthly", AS_OF)).toBe(0.5);
  });

  it("monthly pay: June's check comes on the 1st, so 6 of 12", () => {
    expect(jobLastMonth(ending("2026-06-10"), "monthly", AS_OF)).toBe(6);
  });

  it("biweekly from Friday January 2: the checks through the last day, of 26", () => {
    const at = (end: string) =>
      jobLastMonth(ending(end, "2026-01-02"), "biweekly", AS_OF);
    expect(at("2026-06-10")).toBeCloseTo((12 * 12) / 26, 10);
    // January's three paydays (2nd, 16th, 30th).
    expect(at("2026-01-31")).toBeCloseTo((12 * 3) / 26, 10);
  });

  it("a 27-payday year counts 26, as the cap pass does", () => {
    // From Thursday January 1, 2026 the 27th payday is December 31.
    expect(
      jobLastMonth(ending("2026-12-31", "2026-01-01"), "biweekly", AS_OF),
    ).toBe(12);
  });

  it("weekly from Friday January 2: 23 Fridays by Jun 10, of 52", () => {
    expect(
      jobLastMonth(ending("2026-06-10", "2026-01-02"), "weekly", AS_OF),
    ).toBeCloseTo((12 * 23) / 52, 10);
  });
});
