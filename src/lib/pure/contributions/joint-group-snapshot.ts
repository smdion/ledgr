/** One joint group's card, from its group entry and its rows (jointAccountRows). */
import { contributionCard } from "./contribution-card";
import { groupViews, type ContributionGroupEntry } from "./contribution-group";
import { combinedCoverage } from "@/lib/pure/contributions/limit-coverage";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";

/** A joint group while its rows are read. */
export type JointGroup = {
  entry: ContributionGroupEntry;
  rows: ContributionAccountRow[];
};

/** The group's card. A joint group has no salary, bonus, prior year or room, so its views
 *  are its money alone. Its limit is the household's, as the cap pass holds its rows to it
 *  (0: none, or no limit stored), at the rows' limit coverages (`coverageOf`) combined. */
export function jointGroupSnapshot(
  groupKey: string,
  { entry, rows }: JointGroup,
  coverageOf: (row: ContributionAccountRow) => string | null,
): AccountTypeSnapshot {
  // One limit group's joint rows are all held to the same limit.
  const limits = rows.flatMap((r) => (r.cap?.limit ? [r.cap.limit] : []));
  return contributionCard(groupKey, entry, rows, {
    limitCoverage: combinedCoverage(rows.map(coverageOf)),
    limit: Math.max(0, ...limits),
    // No limit and no salary: no room is read.
    views: groupViews(entry, 0, 0, false),
  });
}
