import type { ContributionSpecAccount } from "@/lib/pure/engine/types";

/** A contribution account's account: its performance account, else none
 *  (it is then an account of its own). */
export function specAccountOf(
  performanceAccountId: number | null | undefined,
): ContributionSpecAccount {
  return performanceAccountId != null
    ? { kind: "performance", performanceAccountId }
    : { kind: "unlinked" };
}

/** A row's value in a map keyed by its performance account; none without one. */
export const byAccount = <T>(
  map: ReadonlyMap<number, T>,
  row: { performanceAccountId: number | null },
) => (row.performanceAccountId ? map.get(row.performanceAccountId) : undefined);
