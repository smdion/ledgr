/** The active accounts no contribution pays, kept to the page's parent
 *  category as the contribution specs are. */
import { useMemo } from "react";
import { inMoneyParent } from "@/lib/config/in-money-parent";
import type { ProjectionQueries } from "./use-projection-queries";

export function useAccountsWithoutContributions(
  engineData: ProjectionQueries["engineQuery"]["data"],
  parentCategoryFilter: string | undefined,
) {
  return useMemo(() => {
    const accounts = engineData?.result
      ? engineData.accountsWithoutContributions
      : undefined;
    if (!accounts || !parentCategoryFilter) return accounts;
    return accounts.filter(inMoneyParent(parentCategoryFilter));
  }, [engineData, parentCategoryFilter]);
}
