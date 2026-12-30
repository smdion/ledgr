/** One account and its balance as typed in first-time setup or New Snapshot: what is missing, and
 *  what it names. */
import {
  getAllCategories,
  getDisplayConfig,
  getParentCategory,
  type ParentCategory,
} from "@/lib/config/account-types";
import { taxTypeLabel } from "@/lib/config/display-labels";
import { taxTypesHeldBy } from "@/lib/config/tax-treatment-buckets";

/** Who can own the account: the household's people by id, or setup's by place in its list. */
export type AccountOwners = readonly { id: number; name: string }[];

export type AccountBalanceDraft = {
  /** As typed; blank is not entered. */
  balance: string;
  /** An `accountKinds` key; "" until one is chosen. */
  kind: string;
  institution: string;
  /** An owner's id, or held jointly; null until chosen. */
  owner: number | "joint" | null;
  /** Asked only where the kind doesn't settle it (`asksCategory`); "" until chosen. */
  category: ParentCategory | "";
};

export const NO_ACCOUNT: AccountBalanceDraft = {
  balance: "",
  kind: "",
  institution: "",
  owner: null,
  category: "",
};

/** Every account type with each kind of money it can hold: one choice settles both, so nobody's
 *  tax is guessed. */
export const accountKinds = () =>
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

export const kindOf = (draft: AccountBalanceDraft) =>
  accountKinds().find((kind) => kind.key === draft.kind);

/** Whether the chosen kind leaves Retirement or Portfolio open. */
export function asksCategory(draft: AccountBalanceDraft): boolean {
  const kind = kindOf(draft);
  return kind !== undefined && getParentCategory(kind.accountType) === null;
}

/** What the draft still needs, in words; null when it names an account. `withCategory`: the form
 *  asks for the category. */
export function accountProblem(
  draft: AccountBalanceDraft,
  owners: AccountOwners,
  { withCategory }: { withCategory: boolean },
): string | null {
  if (draft.balance === "") return "Enter the balance to continue";
  if (Number(draft.balance) < 0) return "The balance can't be below 0";
  if (draft.kind === "") return "Choose the kind of account to continue";
  if (withCategory && asksCategory(draft) && draft.category === "")
    return "Choose a category, Retirement or Portfolio, to continue";
  if (draft.institution.trim() === "")
    return "Enter where the account is held to continue";
  if (owners.length !== 1 && draft.owner === null)
    return "Choose whose account it is to continue";
  return null;
}

/** The account the draft names, with its balance; null while something is missing. With no owner
 *  chosen, a household of one owns it: only two or more people are asked. */
export function typedAccountOf(
  draft: AccountBalanceDraft,
  owners: AccountOwners,
) {
  const kind = kindOf(draft);
  const onlyOwner = owners.length === 1 ? owners[0]!.id : null;
  const owner = draft.owner ?? onlyOwner;
  if (draft.balance === "" || !kind || owner === null) return null;
  return {
    accountType: kind.accountType,
    taxType: kind.taxType,
    institution: draft.institution.trim(),
    /** Null: held jointly. */
    owner: owner === "joint" ? null : owner,
    balance: draft.balance,
    parentCategory:
      asksCategory(draft) && draft.category !== "" ? draft.category : undefined,
  };
}
