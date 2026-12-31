/** Money so far that no current contribution takes, an ended job's or a switched-off contribution's:
 *  a line of its own on that person's cards (accountMoneyShares leaves it on the old row). */
import {
  endedJobLineLabel,
  switchedOffLineLabel,
} from "@/lib/config/display-labels/contributions";
import { addMoney, hasMoney } from "./account-money-shares";
import {
  addRowMoney,
  contributionGroup,
  newGroupEntry,
  type ContributionGroupEntry,
} from "./contribution-group";
import type { MoneySoFar } from "./money-so-far";

type LineRow = Parameters<typeof contributionGroup>[0] &
  Parameters<typeof newGroupEntry>[1] &
  Parameters<typeof addRowMoney>[1] & { id: number; jobId: number | null };

/** Adds the lines of one person's `rows`, each an ended job's (`endedJobIds`) or switched off, to
 *  their groups. Nothing more goes in, so a line plans $0, and its money so far is its Year-end and
 *  what the year's limit counts of it. */
export function addPastMoneyLines(
  categoryMap: Map<string, ContributionGroupEntry>,
  rows: readonly LineRow[],
  endedJobIds: ReadonlySet<number>,
  moneySoFar: ReadonlyMap<number, MoneySoFar>,
  accountLabels: ReadonlyMap<number, string>,
) {
  for (const row of rows) {
    const money = moneySoFar.get(row.id);
    if (!money || !hasMoney(money)) continue;
    const accountId = row.performanceAccountId;
    const group = contributionGroup(
      row,
      accountId === null ? null : accountLabels.get(accountId),
    );
    const isEnded = row.jobId !== null && endedJobIds.has(row.jobId);
    const [kind, labelOf] = isEnded
      ? (["endedJob", endedJobLineLabel] as const)
      : (["switchedOff", switchedOffLineLabel] as const);
    const key = `${kind}:${group.groupKey}`;
    const entry = categoryMap.get(key) ?? {
      ...newGroupEntry(group, row),
      label: labelOf(group.label),
      targetAnnual: null,
      electedPercent: null,
      endedJob: true,
    };
    categoryMap.set(key, entry);
    addRowMoney(entry, row, money, money);
    entry.limitMoney = addMoney(entry.limitMoney, money);
    if (accountId !== null) entry.performanceAccountIds.add(accountId);
  }
}
