/** One joint group's card, from its group entry and its rows (jointAccountRows). */
import type { AccountMoney } from "./account-money-shares";
import { contributionCard } from "./contribution-card";
import { groupViews, type ContributionGroupEntry } from "./contribution-group";
import { resolveIrsLimit } from "@/lib/pure/contributions/irs-limits";
import { combinedCoverage } from "@/lib/pure/contributions/limit-coverage";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";

/** A joint group while its rows are read. */
export type JointGroup = {
  entry: ContributionGroupEntry;
  rows: ContributionAccountRow[];
  /** What its card shows as so far: rows' shares, and the whole planned year of rows with none. */
  soFar: AccountMoney;
};

/** The group's card. A joint group has no salary, bonus, prior year or room, so its views
 *  are its money alone; its limit reads the rows' limit coverages (`coverageOf`) combined. */
export function jointGroupSnapshot(
  groupKey: string,
  { entry, rows, soFar }: JointGroup,
  coverageOf: (row: ContributionAccountRow) => string | null,
  householdAge: number,
  limitsRecord: Record<string, number>,
): AccountTypeSnapshot {
  const limitCoverage = combinedCoverage(rows.map(coverageOf));
  return contributionCard(groupKey, entry, rows, {
    limitCoverage,
    limit: resolveIrsLimit(
      rows[0]!.accountType,
      householdAge,
      limitCoverage,
      limitsRecord,
    ),
    // No limit and no salary: no room is read.
    views: groupViews({ ...entry, ytd: soFar }, 0, 0, false),
  });
}
