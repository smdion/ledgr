/** Which Ledgr accounts a saved budget-app mapping stands for. */

/** A Ledgr account a mapping can name. Two owners' parts share one `localId`. */
export type LocalAccount = {
  localId: string;
  label: string;
  /** Its name without the tracked account's label: a saved mapping can hold it. */
  formerLabel?: string;
  balance: number;
  /** Whose part of a shared account it is; null for the part with no owner. */
  ownerPersonId?: number | null;
};

type SavedMapping = {
  localId?: string;
  localName: string;
  performanceAccountId?: number;
  ownerPersonId?: number | null;
  assetId?: number;
  debtId?: number;
  loanId?: number;
  loanMapType?: "propertyValue" | "loanBalance";
};

/** A mapping's Ledgr id, from its typed ids (the ones a sync reads), else its `localId`;
 *  undefined when it holds only a name. */
export function mappingLocalId(m: SavedMapping): string | undefined {
  if (m.performanceAccountId != null)
    return `performance:${m.performanceAccountId}`;
  if (m.assetId != null) return `asset:${m.assetId}`;
  if (m.debtId != null) return `debt:${m.debtId}`;
  if (m.loanId != null && m.loanMapType != null)
    return `mortgage:${m.loanId}:${m.loanMapType}`;
  return m.localId || undefined;
}

/** The accounts of that name now, else those that had it before their label. */
function accountsNamed<A extends LocalAccount>(name: string, accounts: A[]) {
  const now = accounts.filter((a) => a.label === name);
  return now.length > 0 ? now : accounts.filter((a) => a.formerLabel === name);
}

/**
 * The accounts a mapping stands for, told by its ids. One saved without its part's owner
 * has only its name to pick a part; a name that fits none keeps them all.
 */
export function mappedAccounts<A extends LocalAccount>(
  m: SavedMapping,
  accounts: A[],
): A[] {
  const id = mappingLocalId(m);
  if (id === undefined) return accountsNamed(m.localName, accounts);
  const own = accounts.filter((a) => a.localId === id);
  if (m.ownerPersonId !== undefined)
    return own.filter((a) => a.ownerPersonId === m.ownerPersonId);
  if (own.length > 1) {
    const named = accountsNamed(m.localName, own);
    return named.length > 0 ? named : own;
  }
  if (own.length === 1 || !id.startsWith("asset:")) return own;
  // An asset has a row, so an id, for each year, and syncs by name: an older year's id is
  // found by it. Any other id with no account here is a closed one's, whatever its name.
  return accountsNamed(
    m.localName,
    accounts.filter((a) => a.localId.startsWith("asset:")),
  );
}

/** Per budget account, its mappings and the Ledgr accounts they stand for: each account
 *  once, since two mappings can stand for the same one. */
export function linkedByRemote<
  M extends SavedMapping & { remoteAccountId: string },
  A extends LocalAccount,
>(mappings: M[], accounts: A[]): Map<string, { mappings: M[]; accounts: A[] }> {
  const byRemote = new Map<string, { mappings: M[]; accounts: A[] }>();
  for (const m of mappings) {
    const linked = byRemote.get(m.remoteAccountId);
    byRemote.set(m.remoteAccountId, {
      mappings: [...(linked?.mappings ?? []), m],
      accounts: [
        ...new Set([
          ...(linked?.accounts ?? []),
          ...mappedAccounts(m, accounts),
        ]),
      ],
    });
  }
  return byRemote;
}

/**
 * The mappings that leave it unclear whose money a budget account holds. Two budget accounts
 * share one of the mapping's accounts, so it would count twice. Or its owner has no part while
 * the account holds one that nothing links: that part can be this mapping's, under a new owner.
 */
export function unclearLinks<
  M extends SavedMapping & { remoteAccountId: string },
  A extends LocalAccount,
>(mappings: M[], accounts: A[]): M[] {
  const byRemote = [...linkedByRemote(mappings, accounts).values()];
  const remotesOf = (account: A) =>
    byRemote.filter((linked) => linked.accounts.includes(account)).length;
  return mappings.filter((m) => {
    const linked = mappedAccounts(m, accounts);
    if (linked.length > 0) return linked.some((a) => remotesOf(a) > 1);
    const id = mappingLocalId(m);
    return accounts.some((a) => a.localId === id && remotesOf(a) === 0);
  });
}

/** The name to show for a mapping: its account's name now, else the saved one. */
export function mappedName(m: SavedMapping, accounts: LocalAccount[]): string {
  const names = new Set(mappedAccounts(m, accounts).map((a) => a.label));
  const [name] = names;
  return names.size === 1 && name !== undefined ? name : m.localName;
}
