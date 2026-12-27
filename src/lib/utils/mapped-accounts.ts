/** Which Ledgr accounts a saved budget-app mapping stands for. */

/** A Ledgr account a mapping can name. Two owners' parts share one `localId`. */
export type LocalAccount = {
  localId: string;
  label: string;
  /** Its name without the tracked account's label: a saved mapping can hold it. */
  formerLabel?: string;
  balance: number;
};

type SavedMapping = {
  localId?: string;
  localName: string;
  performanceAccountId?: number;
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
 * The accounts a mapping stands for, told by its id. Its name only picks one of several
 * owners' parts; a name that fits none keeps them all, so no part is offered twice.
 */
export function mappedAccounts<A extends LocalAccount>(
  m: SavedMapping,
  accounts: A[],
): A[] {
  const id = mappingLocalId(m);
  if (id === undefined) return accountsNamed(m.localName, accounts);
  const own = accounts.filter((a) => a.localId === id);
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

/** The name to show for a mapping: its account's name now, else the saved one. */
export function mappedName(m: SavedMapping, accounts: LocalAccount[]): string {
  const names = new Set(mappedAccounts(m, accounts).map((a) => a.label));
  const [name] = names;
  return names.size === 1 && name !== undefined ? name : m.localName;
}
