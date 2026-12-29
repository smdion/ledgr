/** One joint group's card, from its group entry and its rows (jointAccountRows). */
import { contributionCard } from "./contribution-card";
import { groupViews, type ContributionGroupEntry } from "./contribution-group";
import { combinedCoverage } from "@/lib/pure/contributions/limit-coverage";
import { limitHolder } from "@/lib/pure/contributions/joint-caps";
import { getLimitGroup } from "@/lib/config/account-types";
import { sumBy } from "@/lib/utils/math";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";

/** A joint group while its rows are read. */
export type JointGroup = {
  entry: ContributionGroupEntry;
  rows: ContributionAccountRow[];
};

/** The group's card. A joint group has no salary, bonus, prior year or room: its views are its money
 *  alone. Its limit is one owner's for each account, as the cap pass holds them, at most the
 *  household's, at the rows' limit coverages (`coverageOf`) combined. */
export function jointGroupSnapshot(
  groupKey: string,
  { entry, rows }: JointGroup,
  coverageOf: (row: ContributionAccountRow) => string | null,
): AccountTypeSnapshot {
  // One account's rows share its limit.
  const limits = new Map<string, number>();
  for (const row of rows)
    if (row.cap && row.cap.limit !== null)
      limits.set(limitHolder(row), row.cap.limit);
  const householdLimit = rows.find((r) => r.cap)?.cap?.householdLimit;
  const isMissing =
    limits.size === 0 && getLimitGroup(entry.categoryKey) !== null;
  return {
    ...contributionCard(groupKey, entry, rows, {
      limitCoverage: combinedCoverage(rows.map(coverageOf)),
      limit: isMissing
        ? null
        : Math.min(
            householdLimit ?? Infinity,
            sumBy([...limits.values()], (limit) => limit),
          ),
      // No limit and no salary: no room is read.
      views: groupViews(entry, 0, 0, false),
      isMaxedOut: false,
    }),
    ...(householdLimit !== undefined && { householdLimit }),
  };
}
