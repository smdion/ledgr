/** Which contribution rows count on a day when a tracked account is closed (CALCULATIONS
 *  ENG-34). Invented rows: tracked account 90 is closed, 91 and 92 are open. */
import { describe, expect, it } from "vitest";
import { byAccountOpen } from "@/lib/pure/contributions/closed-accounts";
import type { EmployerMatchType } from "@/lib/config/enum-values";

const NO_MATCH: EmployerMatchType = "none";
const asOf = new Date(2026, 6, 1); // 2026-07-01
const closedIds = new Set([90]);
const jobs = [
  { id: 1, endDate: null }, // current
  { id: 2, endDate: "2026-03-31" }, // ended before asOf
  { id: 3, endDate: "2026-12-31" }, // ends later this year: still current
];

function row(
  id: number,
  jobId: number | null,
  performanceAccountId: number | null,
  match: Partial<{
    employerMatchType: EmployerMatchType;
    employerMatchValue: string;
  }> = {},
) {
  return {
    id,
    jobId,
    personId: 7,
    performanceAccountId,
    accountType: "401k",
    subType: null as string | null,
    parentCategory: "Retirement",
    employerMatchType: NO_MATCH,
    employerMatchValue: null as string | null,
    employerMatchRate: null,
    employerMaxMatchPct: null,
    ...match,
  };
}

const ids = (rows: readonly { id: number }[]) => rows.map((r) => r.id);

describe("byAccountOpen", () => {
  it("leaves out a current job's row into a closed account, from today", () => {
    const split = byAccountOpen(
      [row(1, 1, 90), row(2, 1, 91)],
      closedIds,
      jobs,
      asOf,
    );
    expect(ids(split.counting)).toEqual([2]);
    expect(ids(split.closed)).toEqual([1]);
  });

  it("keeps an ended job's row into a closed account: its money is already in", () => {
    const split = byAccountOpen([row(1, 2, 90)], closedIds, jobs, asOf);
    expect(ids(split.counting)).toEqual([1]);
    expect(split.closed).toEqual([]);
  });

  it("treats a job that ends later this year as current", () => {
    const split = byAccountOpen([row(1, 3, 90)], closedIds, jobs, asOf);
    expect(ids(split.closed)).toEqual([1]);
  });

  it("leaves out a personal row into a closed account, and keeps a row with no tracked account", () => {
    const split = byAccountOpen(
      [row(1, null, 90), row(2, null, null)],
      closedIds,
      jobs,
      asOf,
    );
    expect(ids(split.counting)).toEqual([2]);
  });

  it("has the open sibling read the match from the closed row that stores it", () => {
    const terms = {
      employerMatchType: "percent_of_contribution",
      employerMatchValue: "50",
    } as const;
    const split = byAccountOpen(
      [row(1, 1, 90, terms), row(2, 1, 91)],
      closedIds,
      jobs,
      asOf,
    );
    expect(split.counting).toEqual([
      expect.objectContaining({
        id: 2,
        employerMatchType: "none",
        matchTermsFrom: expect.objectContaining({ id: 1, ...terms }),
      }),
    ]);
  });

  it("marks only the first open row of the group, and none when an open row stores a match", () => {
    const terms = {
      employerMatchType: "fixed_annual",
      employerMatchValue: "1000",
    } as const;
    const two = byAccountOpen(
      [row(1, 1, 90, terms), row(2, 1, 91), row(3, 1, 92)],
      closedIds,
      jobs,
      asOf,
    ).counting;
    expect(two.map((r) => r.matchTermsFrom?.id)).toEqual([1, undefined]);
    const own = byAccountOpen(
      [row(1, 1, 90), row(2, 1, 91, terms)],
      closedIds,
      jobs,
      asOf,
    ).counting;
    expect(own.map((r) => r.matchTermsFrom)).toEqual([undefined]);
  });

  it("never gives a closed stock plan's discount to a brokerage on the same job", () => {
    const brokerage = {
      accountType: "brokerage",
      parentCategory: "Portfolio",
    } as const;
    const plan = {
      ...row(1, 1, 90, {
        employerMatchType: "percent_of_contribution",
        employerMatchValue: "15",
      }),
      ...brokerage,
      subType: "ESPP",
    };
    const split = byAccountOpen(
      [plan, { ...row(2, 1, 91), ...brokerage }],
      closedIds,
      jobs,
      asOf,
    );
    expect(ids(split.counting)).toEqual([2]);
    expect(split.counting[0]!.matchTermsFrom).toBeUndefined();
  });

  it("marks nothing in another job's group", () => {
    const terms = {
      employerMatchType: "fixed_annual",
      employerMatchValue: "1000",
    } as const;
    const split = byAccountOpen(
      [row(1, 1, 90, terms), row(2, 3, 91)],
      closedIds,
      jobs,
      asOf,
    );
    expect(split.counting[0]!.matchTermsFrom).toBeUndefined();
  });
});
