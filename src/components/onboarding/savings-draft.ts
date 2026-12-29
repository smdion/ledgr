/** Setup's one savings account: what is typed, what is missing, and what is sent. A blank balance
 *  is "not entered" and sends nothing, whatever else is filled in. */
import { getAllCategories, getDisplayConfig } from "@/lib/config/account-types";
import { taxTypeLabel } from "@/lib/config/display-labels";
import { taxTypesHeldBy } from "@/lib/config/tax-treatment-buckets";

export type SavingsDraft = {
  /** As typed; blank is not entered. */
  balance: string;
  /** A `savingsKinds` key; "" until one is chosen. */
  kind: string;
  institution: string;
  /** A place in the people list, or held jointly; null until chosen. */
  owner: number | "joint" | null;
};

export const NO_SAVINGS: SavingsDraft = {
  balance: "",
  kind: "",
  institution: "",
  owner: null,
};

/** Every account type with each kind of money it can hold: one choice settles both, so nobody's
 *  tax is guessed. */
export const savingsKinds = () =>
  getAllCategories().flatMap((accountType) => {
    const { displayLabel } = getDisplayConfig(accountType);
    const held = taxTypesHeldBy(accountType);
    return held.map((taxType) => ({
      key: `${accountType}:${taxType}`,
      accountType,
      taxType,
      label:
        held.length > 1
          ? `${displayLabel} ${taxTypeLabel(taxType)}`
          : displayLabel,
    }));
  });

/** The account as setup's save sends it; null when no balance is typed. The one person of a
 *  one-person household owns it: only a household of two or more is asked. */
export function savingsAnswer(draft: SavingsDraft, peopleCount: number) {
  if (draft.balance === "") return null;
  const kind = savingsKinds().find((k) => k.key === draft.kind);
  const owner = peopleCount === 1 ? 0 : draft.owner;
  if (!kind || owner === null) return null;
  return {
    accountType: kind.accountType,
    taxType: kind.taxType,
    institution: draft.institution.trim(),
    ownerIndex: owner === "joint" ? null : owner,
    balance: draft.balance,
  };
}

/** What keeps the Savings step from being left, in words; null when it can be. */
export function savingsProblem(
  draft: SavingsDraft,
  peopleCount: number,
): string | null {
  if (draft.balance === "") return null;
  if (Number(draft.balance) < 0) return "The balance can't be below 0";
  if (draft.kind === "") return "Choose the kind of account to continue";
  if (draft.institution.trim() === "")
    return "Enter where the account is held to continue";
  if (peopleCount > 1 && draft.owner === null)
    return "Choose whose account it is to continue";
  return null;
}
