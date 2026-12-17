import { getDisplayConfig } from "@/lib/config/account-types";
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

/**
 * Programmatic account label: {Owner?} {Label?} {SubType || Type} ({Institution}),
 * cased by the config displayLabel (e.g. "Alice 401k (Fidelity)").
 */
export function buildAccountLabel(params: {
  ownerName?: string | null;
  accountType: string;
  subType?: string | null;
  label?: string | null;
  institution: string;
}): string {
  const parts: string[] = [];
  if (params.ownerName) parts.push(params.ownerName);
  if (params.label) parts.push(params.label);
  // Use config displayLabel for proper casing (e.g. 'hsa' → 'HSA', 'brokerage' → 'Brokerage')
  const { displayLabel } = getDisplayConfig(params.accountType, params.subType);
  parts.push(displayLabel);
  const name = parts.join(" ");
  return `${name} (${params.institution})`;
}

/** An account's display name: displayName > built from its parts when the owner
 *  (`partsOwner` first, from ownerFromParts) is known > the stored accountLabel >
 *  built with no owner. Every page uses this, never `displayName ?? accountLabel`. */
export function accountDisplayName(
  account: {
    accountType?: string;
    subType?: string | null;
    label?: string | null;
    institution?: string;
    displayName?: string | null;
    accountLabel?: string | null;
    ownershipType?: string | null;
    partsOwner?: string | null;
  },
  ownerName?: string,
): string {
  // Priority 1: user-set friendly name
  if (account.displayName) return account.displayName;

  // A joint row shows "Joint"; otherwise the caller's ownerName.
  const effectiveOwner =
    account.partsOwner ??
    (account.ownershipType === "joint" ? JOINT_OWNER_LABEL : ownerName);

  // Priority 2: the label built from its parts whenever the owner is known
  // (joint, or the caller's owner name), so a person's rename shows at once;
  // the stored programmatic label only names an owner the caller didn't give.
  if (effectiveOwner && account.accountType && account.institution)
    return buildAccountLabel({
      ownerName: effectiveOwner,
      accountType: account.accountType,
      subType: account.subType,
      label: account.label,
      institution: account.institution,
    });
  if (account.accountLabel) return account.accountLabel;
  // Priority 3: built with no owner (no owner known, no stored label)
  if (account.accountType && account.institution) {
    return buildAccountLabel({
      accountType: account.accountType,
      subType: account.subType,
      label: account.label,
      institution: account.institution,
    });
  }
  // Last resort — never return raw DB keys like "401k"; use config display labels
  if (account.accountType) {
    const { displayLabel } = getDisplayConfig(
      account.accountType,
      account.subType,
    );
    return effectiveOwner ? `${effectiveOwner} ${displayLabel}` : displayLabel;
  }
  return "Unknown";
}
