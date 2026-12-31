/** How the engine payload splits savings between Traditional and Roth, and Simple tax mode's inputs. */
import {
  type AccountCategory,
  categoriesWithTaxPreference,
  isRetirementMoney,
} from "@/lib/config/account-types";
import { emptyTaxBucketMap } from "@/lib/config/tax-treatment-buckets";
import type { capContributions } from "@/lib/pure/contributions/cap-contributions";
import type { buildProfileContribData } from "@/lib/pure/contributions/profile-contrib-data";
import type { SimpleTaxModeParts } from "@/lib/pure/tax/simple-tax-mode";
import type { startingAccounts } from "./accounts";

/** Each account type's Roth share of its contributions. */
export const taxSplitsOf = (
  summaries: ReturnType<typeof capContributions>["contribByCategory"],
) =>
  Object.fromEntries(
    categoriesWithTaxPreference().map((cat) => [
      cat,
      summaries[cat].rothFraction,
    ]),
  ) as Partial<Record<AccountCategory, number>>;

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
      taxSplits: taxSplitsOf(retirementContributionTotals.contribByCategory),
    },
  };

  return { simpleTaxMode };
}
