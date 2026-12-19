/** An ended job's money so far that no current contribution takes: a line of its own on that
 *  person's cards (accountMoneyShares leaves it on the ended job's own row). */
import { endedJobLineLabel } from "@/lib/config/display-labels/contributions";
import { addMoney, hasMoney, type AccountMoney } from "./account-money-shares";
import type { ContributionAccountRow } from "./contribution-account-row";
import {
  contributionGroup,
  newGroupEntry,
  taxSideOf,
  type ContributionGroupEntry,
} from "./contribution-group";

/** Adds the lines of one person's ended jobs (`endedJobIds`) to their groups. Nothing more goes
 *  in, so a line plans $0 and its Year-end is its money so far. */
export function addEndedJobLines(
  categoryMap: Map<string, ContributionGroupEntry>,
  rows: readonly ContributionAccountRow[],
  endedJobIds: ReadonlySet<number>,
  moneySoFar: ReadonlyMap<number, AccountMoney>,
  accountLabels: ReadonlyMap<number, string>,
) {
  for (const row of rows) {
    const money = moneySoFar.get(row.id);
    if (row.jobId === null || !endedJobIds.has(row.jobId)) continue;
    if (!money || !hasMoney(money)) continue;
    const accountId = row.performanceAccountId;
    const group = contributionGroup(
      row,
      accountId === null ? null : accountLabels.get(accountId),
    );
    const key = `endedJob:${group.groupKey}`;
    const entry = categoryMap.get(key) ?? {
      ...newGroupEntry(group, row, null),
      label: endedJobLineLabel(group.label),
      targetAnnual: null,
      electedPercent: null,
    };
    categoryMap.set(key, entry);
    entry.ytd = addMoney(entry.ytd, money);
    entry.blendedEmployee += money.contributions;
    entry.blendedMatch += money.employerMatch;
    entry.endedJob ??= { preTax: 0, taxFree: 0, afterTax: 0, hsa: 0 };
    entry.endedJob[taxSideOf(row.taxTreatment)] += money.contributions;
    if (accountId !== null) entry.performanceAccountIds.add(accountId);
  }
}
