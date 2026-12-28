import { isPullMapping } from "@/lib/pure/sync/account-mapping";
import {
  linkedByRemote,
  mappedName,
  unclearLinks,
  type LocalAccount,
} from "@/lib/utils/mapped-accounts";
import { safeDivide, sumBy } from "@/lib/utils/math";

type PullMapping = Parameters<typeof isPullMapping>[0] &
  Parameters<typeof linkedByRemote>[0][number];

/** The budget accounts that pull, and the links into them that are unclear. */
function pullLinks<M extends PullMapping, A extends LocalAccount>(
  mappings: M[],
  parts: A[],
) {
  const pulls = [...linkedByRemote(mappings, parts)].filter(([, linked]) =>
    linked.mappings.some(isPullMapping),
  );
  const unclear = new Set(
    unclearLinks(
      pulls.flatMap(([, linked]) => linked.mappings),
      parts,
    ),
  );
  return { pulls, unclear };
}

/** The accounts whose pulled balance Ledgr can't place, by name. */
export function unclearPulls(
  mappings: PullMapping[],
  parts: LocalAccount[],
): string[] {
  const { unclear } = pullLinks(mappings, parts);
  return [...new Set([...unclear].map((m) => mappedName(m, parts)))];
}

/**
 * Each part's share of the balance pulled from its budget account: the parts linked to one
 * share it in proportion to what they hold. A budget account with an unclear link gives
 * nothing, as a push refuses to send there (`unclearLinks`).
 */
export function pulledShares<M extends PullMapping, A extends LocalAccount>(
  mappings: M[],
  parts: A[],
  balances: ReadonlyMap<string, number>,
): Map<A, number> {
  const { pulls, unclear } = pullLinks(mappings, parts);
  const shares = new Map<A, number>();
  for (const [remote, linked] of pulls) {
    const balance = balances.get(remote);
    // The cache may hold no number where a figure was missing.
    if (typeof balance !== "number") continue;
    if (linked.mappings.some((m) => unclear.has(m))) continue;
    const { accounts } = linked;
    const held = sumBy(accounts, (a) => a.balance);
    if (held === 0 && accounts.length > 1) continue;
    for (const part of accounts)
      shares.set(
        part,
        accounts.length === 1
          ? balance
          : part.balance * safeDivide(balance, held),
      );
  }
  return shares;
}
