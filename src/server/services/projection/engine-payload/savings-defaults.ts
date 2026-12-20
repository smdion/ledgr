/** How the engine payload splits new savings by default: by account type, and Traditional or Roth. */
import {
  type AccountCategory,
  categoriesWithTaxPreference,
  getAllCategories,
} from "@/lib/config/account-types";
import type { capContributions } from "@/lib/pure/contributions/cap-contributions";
import { sumBy } from "@/lib/utils/math";

/** Each account type's share of the contributions, and its Roth share. */
export const splitsOf = (
  summaries: ReturnType<typeof capContributions>["contribByCategory"],
) => {
  const total = sumBy(Object.values(summaries), (c) => c.annual);
  return {
    accountSplits: Object.fromEntries(
      getAllCategories().map((cat) => [
        cat,
        total > 0 ? summaries[cat].annual / total : 0,
      ]),
    ) as Record<AccountCategory, number>,
    taxSplits: Object.fromEntries(
      categoriesWithTaxPreference().map((cat) => [
        cat,
        summaries[cat].rothFraction,
      ]),
    ) as Partial<Record<AccountCategory, number>>,
  };
};
