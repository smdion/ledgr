/** A stored contribution row as the grouped employer match reads it (computeGroupedEmployerMatch). */
import { toNumber } from "@/lib/utils/numbers";
import { type GroupableMatchRow, storedMatchRate } from "./employer-match";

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
