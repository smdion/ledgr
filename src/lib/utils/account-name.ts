import { getDisplayConfig } from "@/lib/config/account-types";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";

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
 *  (`partsOwner` first) is known > the stored accountLabel > built with no owner.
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
  // (joint, or the caller's owner name), so a person's rename shows at once;
  // the stored programmatic label only names an owner the caller didn't give.
  if (effectiveOwner && account.accountType && account.institution)
    return buildAccountLabel({
      ownerName: effectiveOwner,
      accountType: account.accountType,
      subType: account.subType,
      label,
      institution: account.institution,
    });
  if (account.accountLabel) return account.accountLabel;
  // Priority 3: built with no owner (no owner known, no stored label)
  if (account.accountType && account.institution) {
    return buildAccountLabel({
      accountType: account.accountType,
      subType: account.subType,
      label,
      institution: account.institution,
    });
  }
  // Last resort — never return raw DB keys like "401k"; use config display labels
  if (account.accountType) {
    const { displayLabel } = getDisplayConfig(
      account.accountType,
      account.subType,
    );
    return [effectiveOwner, label, displayLabel].filter(Boolean).join(" ");
  }
  return "Unknown";
}
