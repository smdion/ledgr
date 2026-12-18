import { describe, expect, it } from "vitest";
import { jointAccountRows } from "@/lib/pure/contributions/joint-accounts";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";
import { payCalendarDayOf } from "@/lib/utils/date";

/** A household joint brokerage row, $`monthly` a month, with a flat employer
 *  contribution of $600 a year. */
const jointRow = (
  id: number,
  monthly: number,
  performanceAccountId: number | null = null,
  employerMatchType: "fixed_annual" | "none" = "fixed_annual",
): ContributionAccountRow => ({
  id,
  jobId: null,
  personId: null,
  performanceAccountId,
  accountType: "brokerage",
  parentCategory: "Portfolio",
  subType: null,
  label: null,
  contributionMethod: "fixed_monthly",
  contributionValue: String(monthly),
  taxTreatment: "after_tax",
  employerMatchType,
  employerMatchValue: "600",
  employerMatchRate: null,
  employerMaxMatchPct: null,
  employerMatchTaxTreatment: "pre_tax",
  hsaCoverageType: null,
  isPayrollDeducted: false,
  ownership: "joint",
  fromBonus: undefined,
  capPassed: true,
  isActive: true,
  targetAnnual: null,
  allocationPriority: 0,
  priorYearContribAmount: "0",
  priorYearContribYear: null,
});

function jointMatches(rows: ContributionAccountRow[]) {
  const out: AccountTypeSnapshot[] = [];
  jointAccountRows(
    rows,
    [],
    new Map(),
    payCalendarDayOf("2026-03-01"),
    new Set(),
    new Map(),
    new Map(),
    40,
    {},
    out,
    { filingStatus: "Single", people: [] },
  );
  return out.map((a) => [a.employerMatch, a.employerMatchAvailable]);
}

describe("jointAccountRows: a joint account's employer money", () => {
  it("is counted once for unlinked joint rows of one type, shared by contribution", () => {
    // One match group (no job, no person, no tracked account): $600 a year
    // once, split 1,200 : 3,600 as the Projection splits it.
    expect(jointMatches([jointRow(1, 100), jointRow(2, 300)])).toEqual([
      [150, 150],
      [450, 450],
    ]);
  });

  it("is shared with an unmatched row of the same group, as one account's splits", () => {
    // Only row 1 carries match terms; its $600 is the group's, split by contribution.
    expect(
      jointMatches([jointRow(1, 100), jointRow(2, 300, null, "none")]),
    ).toEqual([
      [150, 150],
      [450, 450],
    ]);
  });

  it("is each account's own when the rows pay into different tracked accounts", () => {
    expect(jointMatches([jointRow(1, 100, 11), jointRow(2, 300, 12)])).toEqual([
      [600, 600],
      [600, 600],
    ]);
  });
});
