/** Who owns an account held in parts, read from the parts. */
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";
import { resolveOwnerName } from "@/lib/utils/resolve-owner";

type OwnedAccount = {
  ownershipType?: string | null;
  ownerPersonId?: number | null;
};

/** Each distinct owner of the parts: a part with no owner is the account's owner,
 *  or null (really joint) under a joint account. More than one = the parts differ. */
export function partOwnerIds(
  parts: readonly { ownerPersonId: number | null }[],
  account: OwnedAccount,
): (number | null)[] {
  const joint = account.ownershipType === "joint";
  return [
    ...new Set(
      parts.map(
        (p) =>
          p.ownerPersonId ?? (joint ? null : (account.ownerPersonId ?? null)),
      ),
    ),
  ];
}

/**
 * An account's owner, derived from its parts: one person → that person, several → all
 * named ("Alex & Sam"), "Joint" only when every part is really joint (no owner under a
 * joint account). With no parts, the account's own owner; null when no one is known.
 */
export function ownerFromParts(
  parts: readonly { ownerPersonId: number | null }[],
  names: ReadonlyMap<number, string>,
  account: OwnedAccount,
): string | null {
  const joint = account.ownershipType === "joint";
  if (parts.length === 0)
    return joint
      ? JOINT_OWNER_LABEL
      : resolveOwnerName(account.ownerPersonId, names);
  const ids = partOwnerIds(parts, account);
  if (ids.every((id) => id === null)) return joint ? JOINT_OWNER_LABEL : null;
  const people = ids
    .flatMap((id) => (id == null ? [] : [id]))
    .sort((a, b) => a - b)
    .flatMap((id) => resolveOwnerName(id, names) ?? []);
  return people.length > 0 ? people.join(" & ") : null;
}
