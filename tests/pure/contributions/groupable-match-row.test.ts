/** groupableMatchRow: a stored row's match terms as the grouped match reads them. Invented figures. */
import { describe, expect, it } from "vitest";
import { groupableMatchRow } from "@/lib/pure/contributions/groupable-match-row";
import { storedMatchRate } from "@/lib/pure/contributions/contribution-amount";

const stored = {
  id: 7,
  jobId: 3,
  personId: 1,
  performanceAccountId: null,
  accountType: "401k" as const,
  subType: null,
  parentCategory: "Retirement" as const,
  contributionMethod: "percent_of_salary" as const,
  employerMatchType: "percent_of_contribution" as const,
  employerMatchValue: "50",
  employerMatchRate: "0.5",
  employerMaxMatchPct: "0.06",
  employerMatchTaxTreatment: "pre_tax" as const,
};

describe("groupableMatchRow", () => {
  it("reads the stored terms as numbers and takes the money, pay and room it is given", () => {
    const row = groupableMatchRow(stored, 9_000, 100_000, 0.2);
    expect(row).toMatchObject({
      id: 7,
      annual: 9_000,
      salary: 100_000,
      employerMatchValue: 50,
      employerMatchRate: storedMatchRate("0.5"),
      employerMaxMatchPct: 0.06,
      deferralRoomShare: 0.2,
    });
  });

  it("keeps no room bound when the caller gives none", () => {
    expect(
      groupableMatchRow(stored, 9_000, 100_000, null).deferralRoomShare,
    ).toBeNull();
  });
});
