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

/** The same institution, in any letters, with the same type and owner. */
export function sameName(
  a: AccountName<string>,
  b: AccountName<string>,
): boolean {
  const name = (institution: string) => institution.trim().toLowerCase();
  return (
    name(a.institution) === name(b.institution) &&
    a.accountType === b.accountType &&
    a.ownerPersonId === b.ownerPersonId
  );
}

/** Whether two typed balances are for one part of one account: a list takes only one of them. An
 *  account's Traditional and Roth money are two parts. */
export function sameTypedPart<TaxType extends string>(
  a: AccountName<string> & { taxType: TaxType },
  b: AccountName<string> & { taxType: TaxType },
): boolean {
  return sameName(a, b) && a.taxType === b.taxType;
}

/** The tracked account a typed one names (`sameName`), so typing it again makes no twin. One with
 *  a sub-type or label of its own has another name. */
export function trackedAccountOf<Tracked extends TrackedAccount<string>>(
  typed: AccountName<string>,
  tracked: readonly Tracked[],
): Tracked | undefined {
  const named = tracked.filter(
    (account) => sameName(account, typed) && !account.subType && !account.label,
  );
  return named.find((account) => account.isActive) ?? named[0];
}

/** The typed balances added up; null with none typed, which isn't $0. */
export const typedTotal = (
  typed: readonly { balance: string }[],
): number | null =>
  typed.length === 0
    ? null
    : typed.reduce((total, { balance }) => total + Number(balance), 0);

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
