import { TRPCError } from "@trpc/server";
import {
  getDisplayConfig,
  getParentCategory,
  type AccountCategory,
  type ParentCategory,
} from "@/lib/config/account-types";

/**
 * The parent category a new account row is saved with, the one rule every create
 * follows: the one `given` (chosen, or the tracked account's), else its type's.
 * Refused when the type has none, because no answer is safe to assume: the
 * Projection never spends Portfolio money.
 */
export function categoryForNewAccount<Category extends string>(
  accountType: AccountCategory,
  given: Category | null | undefined,
): Category | ParentCategory {
  const category = given ?? getParentCategory(accountType);
  if (category) return category;
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: `Choose a Category, Retirement or Portfolio, for this ${getDisplayConfig(accountType).displayLabel} account.`,
  });
}
