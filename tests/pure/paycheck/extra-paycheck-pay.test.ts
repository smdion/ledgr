/** A job's extra paycheck: its amount in a month ahead and what a month holds of one the budget
 *  keeps. Made-up jobs, worked by hand. */
import { describe, it, expect } from "vitest";
import {
  extraPaycheckIn,
  keptExtraPaycheck,
  keptExtraPaychecks,
} from "@/lib/pure/paycheck/extra-paycheck-pay";

// Paid Jan 2, 2026 and every 14 days: three checks in January 2026.
const JANUARY = "2026-01-01";

describe("extraPaycheckIn", () => {
  it("grows today's net pay from this year to the month's year", () => {
    const today = { netPay: 3000, thisYear: 2025 };
    const growth = { 2026: { type: "pct" as const, value: 10 } };
    expect(extraPaycheckIn(JANUARY, today, growth)).toBeCloseTo(3300, 8);
    expect(extraPaycheckIn("2025-05", today, growth)).toBe(3000);
    expect(extraPaycheckIn(JANUARY, today)).toBe(3000);
  });
});

describe("keptExtraPaycheck", () => {
  const twoChecks = { netPay: 3000, perMonth: 2 };
  const job = {
    payPeriod: "biweekly",
    anchorPayDate: "2026-01-02",
    startDate: "2020-01-01",
    endDate: null,
    firstCheckEarlyYear: null,
  };

  it("is one more check at today's net pay, with paused rules or none", () => {
    const paused = {
      ...job,
      extraPaycheckRouting: { rules: [{}], enabled: false },
    };
    expect(keptExtraPaycheck(paused, twoChecks, JANUARY)).toBe(3000);
    expect(keptExtraPaycheck(job, twoChecks, JANUARY)).toBe(3000);
  });

  it("adds only what the month's three checks still lack", () => {
    const pay = { netPay: 3000, perMonth: 2.5 };
    expect(keptExtraPaycheck(job, pay, JANUARY)).toBe(1500);
  });

  it("is nothing when the third check falls before the job starts", () => {
    // January's checks: Jan 2, 16 and 30.
    const starts = { ...job, startDate: "2026-01-05" };
    expect(keptExtraPaycheck(starts, twoChecks, JANUARY)).toBe(0);
  });

  it("adds up across jobs: a routed one, one paid other weeks and one with no net pay add none", () => {
    const pay = (perCheck: number | null) => ({ netPay: { perCheck } });
    const jobs = [
      { ...job, ...pay(3000) },
      { ...job, ...pay(1000) },
      { ...job, ...pay(null) },
      job,
      { ...job, ...pay(7000), extraPaycheckRouting: { rules: [{}] } },
      // January's checks: Jan 9 and 23.
      { ...job, ...pay(9000), anchorPayDate: "2026-01-09" },
    ];
    expect(keptExtraPaychecks(jobs, JANUARY)).toBe(4000);
  });
});
