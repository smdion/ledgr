import { getDisplayConfig } from "@/lib/config/account-types";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";

/** Whether an account's label or name already opens with its owner's name ("Alice",
 *  "Alice's Roth"), as a whole word: "Alternative" doesn't open with "Al". */
export function opensWithOwner(label: string, ownerName: string): boolean {
  return (
    label.toLowerCase().startsWith(ownerName.toLowerCase()) &&
    !/[\p{L}\p{N}]/u.test(label.charAt(ownerName.length))
  );
}

/**
 * Programmatic account label: {Owner?} {Label?} {SubType || Type} ({Institution}?),
 * cased by the config displayLabel (e.g. "Alice 401(k) (Fidelity)"). A label that
 * opens with the owner's name names the owner, so the name isn't said twice.
 */
export function buildAccountLabel(params: {
  ownerName?: string | null;
  accountType: string;
  subType?: string | null;
  label?: string | null;
  institution?: string;
}): string {
  const { ownerName, label, institution } = params;
  const parts: string[] = [];
  if (ownerName && !(label && opensWithOwner(label, ownerName)))
    parts.push(ownerName);
  if (label) parts.push(label);
  // Use config displayLabel for proper casing (e.g. 'hsa' → 'HSA', 'brokerage' → 'Brokerage')
  const { displayLabel } = getDisplayConfig(params.accountType, params.subType);
  parts.push(displayLabel);
  if (institution) parts.push(`(${institution})`);
  return parts.join(" ");
}

/** A tracked account's name built from its own parts and its owner's name ("Joint" for a joint
 *  account), whatever display name the household gave it. */
export const ownAccountName = (
  account: Omit<Parameters<typeof buildAccountLabel>[0], "ownerName"> & {
    ownershipType: string;
  },
  ownerName: string | null,
): string =>
  buildAccountLabel({
    ...account,
    ownerName:
      account.ownershipType === "joint" ? JOINT_OWNER_LABEL : ownerName,
  });

/** What a server row carries so that a page can name the account again. */
export function accountNameFields(
  account: Parameters<typeof accountDisplayName>[0],
) {
  return {
    accountLabel: accountDisplayName(account),
    label: account.label ?? null,
    displayName: account.displayName ?? null,
  };
}

/** An account's display name: displayName > built from its parts when the owner
 *  (`partsOwner` first) is known > the `accountLabel` the server built > built with no owner.
 *  `label` is a required key: it tells two like accounts apart. */
export function accountDisplayName(
  account: {
    accountType?: string;
    subType?: string | null;
    label: string | null | undefined;
    institution?: string;
    /** The tracked account's label, for a row with none of its own. */
    trackedLabel?: string | null;
    displayName?: string | null;
    /** The name the server built (`accountNameFields`, `ownAccountName`). */
    accountLabel?: string | null;
    ownershipType?: string | null;
    partsOwner?: string | null;
  },
  ownerName?: string,
): string {
  // Priority 1: user-set friendly name
  if (account.displayName) return account.displayName;
  const label = account.label || account.trackedLabel;

  // A joint row shows "Joint"; otherwise the caller's ownerName.
  const effectiveOwner =
    account.partsOwner ??
    (account.ownershipType === "joint" ? JOINT_OWNER_LABEL : ownerName);

  // Priority 2: the label built from its parts whenever the owner is known
  // (joint, or the caller's owner name); the name the server built only names
  // an owner the caller didn't give.
  if (effectiveOwner && account.accountType && account.institution)
    return buildAccountLabel({
      ownerName: effectiveOwner,
      accountType: account.accountType,
      subType: account.subType,
      label,
      institution: account.institution,
    });
  if (account.accountLabel) return account.accountLabel;
  // Priority 3: built from what is known (no owner or no institution, no name from the server)
  if (account.accountType)
    return buildAccountLabel({
      ownerName: effectiveOwner,
      accountType: account.accountType,
      subType: account.subType,
      label,
      institution: account.institution,
    });
  return "Unknown";
}
