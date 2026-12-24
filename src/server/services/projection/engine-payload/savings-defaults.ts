/** How the engine payload splits new savings by default: by account type, and Traditional or Roth. */
import {
  type AccountCategory,
  categoriesWithTaxPreference,
  getAllCategories,
  isRetirementMoney,
} from "@/lib/config/account-types";
import { emptyTaxBucketMap } from "@/lib/config/tax-treatment-buckets";
import type { capContributions } from "@/lib/pure/contributions/cap-contributions";
import type { buildProfileContribData } from "@/lib/pure/contributions/profile-contrib-data";
import type { SimpleTaxModeParts } from "@/lib/pure/tax/simple-tax-mode";
import { sumBy } from "@/lib/utils/math";
import type { startingAccounts } from "./accounts";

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

/** Simple tax mode's starting balances and savings defaults, from retirement money alone. */
export function simpleModeParts(
  portfolioByTaxTypeByParentCat: ReturnType<
    typeof startingAccounts
  >["portfolioByTaxTypeByParentCat"],
  contributionData: ReturnType<typeof buildProfileContribData>,
  retirementContributionTotals: ReturnType<
    typeof capContributions
  >["retirementContributionTotals"],
) {
  // Simple tax mode's retirement-only inputs (lib/pure/tax/simple-tax-mode.ts).
  const simpleTaxMode: SimpleTaxModeParts = {
    retirementBuckets: Object.entries(portfolioByTaxTypeByParentCat)
      .filter(([parent]) => isRetirementMoney(parent))
      .reduce(
        (t, [, b]) => ({
          preTax: t.preTax + b.preTax,
          taxFree: t.taxFree + b.taxFree,
          hsa: t.hsa + b.hsa,
          afterTax: t.afterTax + b.afterTax,
          afterTaxBasis: t.afterTaxBasis + b.afterTaxBasis,
        }),
        { ...emptyTaxBucketMap(), afterTaxBasis: 0 },
      ),
    defaults: {
      ...contributionData.retirementOnly,
      ...splitsOf(retirementContributionTotals.contribByCategory),
    },
  };

  return { simpleTaxMode };
}
