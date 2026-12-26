import type { SimplefinAccountListItem } from "./simplefin-account-row";

/** Group accounts by institution, preserving the orgName/accountName order the query already returns. */
export function groupAccountsByOrg(
  accounts: SimplefinAccountListItem[],
): Array<[string, SimplefinAccountListItem[]]> {
  const groups = new Map<string, SimplefinAccountListItem[]>();
  for (const account of accounts) {
    const existing = groups.get(account.orgName);
    if (existing) existing.push(account);
    else groups.set(account.orgName, [account]);
  }
  return Array.from(groups.entries());
}
