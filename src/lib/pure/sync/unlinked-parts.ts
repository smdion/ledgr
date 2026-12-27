import type { NotSentPart } from "@/lib/config/snapshot-sync-labels";
import { isPushedMapping } from "@/lib/pure/sync/account-mapping";
import { mappedAccounts, type LocalAccount } from "@/lib/utils/mapped-accounts";

type Link = Parameters<typeof mappedAccounts>[0] &
  Parameters<typeof isPushedMapping>[0];

/** The parts no link covers, holding money, in an account another part of which is sent. */
export function partsNotSent(
  mappings: Link[],
  parts: (LocalAccount & { performanceAccountId: number })[],
): NotSentPart[] {
  const covered = (links: Link[]) =>
    new Set(links.flatMap((m) => mappedAccounts(m, parts)));
  const links = mappings.filter((m) => m.performanceAccountId != null);
  const linked = covered(links);
  const sent = new Set(
    [...covered(links.filter(isPushedMapping))].map(
      (p) => p.performanceAccountId,
    ),
  );
  return parts
    .filter((p) => sent.has(p.performanceAccountId) && !linked.has(p))
    .filter((p) => p.balance !== 0)
    .map(({ label, balance }) => ({ label, amount: balance }));
}
