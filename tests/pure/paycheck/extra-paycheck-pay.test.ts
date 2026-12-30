/** A job's extra paycheck: its schedule, its saved amount and what a month holds of one the budget
 *  keeps. Made-up jobs, worked by hand. */
import { describe, it, expect } from "vitest";
import {
  extraPaycheckSchedule,
  keptExtraPaycheck,
  netPaySnapshot,
  savedExtraPaycheck,
} from "@/lib/pure/paycheck/extra-paycheck-pay";

// Paid Jan 2, 2026 and every 14 days: three checks in January 2026.
const entry = { payPeriod: "biweekly", anchorPayDate: "2026-01-02" };
const JANUARY = "2026-01-01";

describe("extraPaycheckSchedule", () => {
  it("reads the schedule saved with the routing, else the job's entry", () => {
    const saved = { payPeriod: "weekly", anchorPayDate: "2026-01-07" };
    expect(extraPaycheckSchedule(saved, entry)).toEqual(saved);
    expect(extraPaycheckSchedule({}, entry)).toEqual(entry);
    expect(extraPaycheckSchedule(null, undefined)).toEqual({
      payPeriod: null,
      anchorPayDate: null,
    });
  });

  it("a saved schedule with no payday stays without one", () => {
    expect(extraPaycheckSchedule({ anchorPayDate: null }, entry)).toEqual({
      payPeriod: "biweekly",
      anchorPayDate: null,
    });
  });
});

describe("savedExtraPaycheck", () => {
  it("grows the saved net pay from its base year to the month's year", () => {
    const routing = {
      baseNetPayPerCheck: 3000,
      baseYear: 2025,
      yearlyGrowth: { 2026: { type: "pct" as const, value: 10 } },
    };
    expect(savedExtraPaycheck(routing, JANUARY, 2026)).toBeCloseTo(3300, 8);
    expect(savedExtraPaycheck(routing, "2025-05", 2026)).toBe(3000);
  });

  it("is undefined, never $0, with no net pay saved", () => {
    expect(savedExtraPaycheck({ baseYear: 2026 }, JANUARY, 2026)).toBe(
      undefined,
    );
    expect(savedExtraPaycheck(null, JANUARY, 2026)).toBe(undefined);
  });
});

describe("netPaySnapshot", () => {
  it("dates the net pay with the year it was worked out in, with its schedule", () => {
    const pay = { netPayPerCheck: 3100, ...entry };
    expect(netPaySnapshot(pay, new Date(2027, 4, 1))).toEqual({
      baseNetPayPerCheck: 3100,
      baseYear: 2027,
      ...entry,
    });
  });
});

describe("keptExtraPaycheck", () => {
  const twoChecks = { netPay: 3000, perMonth: 2 };
  const job = {
    ...entry,
    startDate: "2020-01-01",
    endDate: null,
    firstCheckEarlyYear: null,
  };

  it("is one more check at today's net pay, whatever amount is saved for later months", () => {
    const extraPaycheckRouting = {
      rules: [{}],
      enabled: false,
      baseNetPayPerCheck: 2900,
      baseYear: 2026,
    };
    const routed = { ...job, extraPaycheckRouting };
    expect(keptExtraPaycheck(routed, twoChecks, JANUARY)).toBe(3000);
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
});
