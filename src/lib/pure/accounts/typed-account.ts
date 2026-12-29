/** An account typed beside its balance (first-time setup, New Snapshot): the tracked account it
 *  names, or why it can't be saved. */
import {
  isRetirementParent,
  type ParentCategory,
} from "@/lib/config/account-types";

type AccountName<Type> = {
  institution: string;
  accountType: Type;
  /** Null: held jointly. */
  ownerPersonId: number | null;
};

/** An account as it is stored, its type and category as the stored text. */
type TrackedAccount<Stored> = AccountName<Stored> & {
  subType: string | null;
  label: string | null;
  parentCategory: Stored;
  isActive: boolean;
};

/** The tracked account a typed one names, so typing it again makes no twin: the same institution,
 *  type and owner. One with a sub-type or label of its own has another name. */
export function trackedAccountOf<Tracked extends TrackedAccount<string>>(
  typed: AccountName<string>,
  tracked: readonly Tracked[],
): Tracked | undefined {
  const name = (institution: string) => institution.trim().toLowerCase();
  const named = tracked.filter(
    (account) =>
      name(account.institution) === name(typed.institution) &&
      account.accountType === typed.accountType &&
      account.ownerPersonId === typed.ownerPersonId &&
      !account.subType &&
      !account.label,
  );
  return named.find((account) => account.isActive) ?? named[0];
}

/** Why a balance typed for `tracked` can't be saved: the account is closed, or the category chosen
 *  isn't the one it has. Null when it can. */
export function typedAccountRefusal(
  typed: { parentCategory?: ParentCategory | undefined },
  tracked: Pick<TrackedAccount<string>, "parentCategory" | "isActive">,
): "closed" | "category" | null {
  if (!tracked.isActive) return "closed";
  return typed.parentCategory &&
    isRetirementParent(typed.parentCategory) !==
      isRetirementParent(tracked.parentCategory)
    ? "category"
    : null;
}
