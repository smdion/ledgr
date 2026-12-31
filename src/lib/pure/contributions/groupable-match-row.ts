/** A stored contribution row as the grouped employer match reads it (computeGroupedEmployerMatch). */
import { toNumber } from "@/lib/utils/numbers";
import { storedMatchRate } from "./contribution-amount";
import type { GroupableMatchRow } from "./employer-match";
import type { ContributionRow } from "./contribution-rows";

type StoredMatchFields =
  "employerMatchValue" | "employerMatchRate" | "employerMaxMatchPct";

/** A contribution row with its stored match terms, as computeGroupedEmployerMatch reads it:
 *  `annual` its yearly money, `salary` the pay its match is figured on, `deferralRoomShare` the
 *  bound on its match available (GroupableMatchRow.deferralRoomShare). */
export function groupableMatchRow(
  c: Omit<
    GroupableMatchRow,
    "annual" | "salary" | "deferralRoomShare" | StoredMatchFields
  > & {
    employerMatchValue: string | null;
    employerMatchRate: string | number | null;
    employerMaxMatchPct: string | null;
  },
  annual: number,
  salary: number,
  deferralRoomShare: number | null,
): GroupableMatchRow {
  return {
    id: c.id,
    jobId: c.jobId,
    personId: c.personId,
    performanceAccountId: c.performanceAccountId,
    accountType: c.accountType,
    subType: c.subType,
    parentCategory: c.parentCategory,
    annual,
    contributionMethod: c.contributionMethod,
    salary,
    employerMatchType: c.employerMatchType,
    employerMatchValue: toNumber(c.employerMatchValue),
    employerMatchRate: storedMatchRate(c.employerMatchRate),
    employerMaxMatchPct: toNumber(c.employerMaxMatchPct),
    employerMatchTaxTreatment: c.employerMatchTaxTreatment,
    deferralRoomShare,
  };
}

/** groupableMatchRow for a reader of the match's dollars only (matchAnnual, matchAvailableAnnual):
 *  a ContributionRow carries no match tax side, and such a reader never reads it. */
export function matchDollarsRow(
  c: ContributionRow,
  annual: number,
  salary: number,
  deferralRoomShare: number | null,
): GroupableMatchRow {
  return groupableMatchRow(
    {
      ...c,
      employerMatchRate: c.employerMatchRate ?? null,
      employerMatchTaxTreatment: "pre_tax",
    },
    annual,
    salary,
    deferralRoomShare,
  );
}
