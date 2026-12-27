/** A snapshot row's share of its performance account's cost basis. */
import {
  tracksCostBasis,
  type AccountCategory,
} from "@/lib/config/account-types";
import { toNumber } from "@/lib/utils/numbers";
import { roundToCents, sumBy } from "@/lib/utils/math";

type BasisRow = {
  row: { performanceAccountId?: number | null; amount: number };
  category: AccountCategory;
};
/** A stock plan's recorded purchases: their market value, and the employer's discount in it. */
export type PlanPurchases = { marketValue: number; discount: number };
type BasisAccount = {
  id: number;
  isActive: boolean;
  accountType: Parameters<typeof tracksCostBasis>[0];
  costBasis: string | null;
  /** A discount plan's recorded purchases; absent for any other account, or with none recorded. */
  purchases?: PlanPurchases;
};

/** The price paid at its market value at purchase, by the recorded purchases' average discount. */
function atMarketValue(paid: number, purchases: PlanPurchases | undefined) {
  if (!purchases) return paid;
  const { marketValue, discount } = purchases;
  const paidOfRecorded = marketValue - discount;
  return discount > 0 && paidOfRecorded > 0
    ? paid * (marketValue / paidOfRecorded)
    : paid;
}

/** Each row's known basis: its account's cost_basis (a stock plan's at market value)
 *  shared by amount over the account's rows. null when the row's category or its account's type keeps
 *  no basis, or none is entered; 0 is a real zero basis. */
export function rowBasisOf(
  rows: readonly BasisRow[],
  accounts: readonly BasisAccount[],
): (row: BasisRow) => number | null {
  const byId = new Map(accounts.map((p) => [p.id, p]));
  return ({ row, category }) => {
    const id = row.performanceAccountId;
    if (id == null || !tracksCostBasis(category)) return null;
    const account = byId.get(id);
    if (!account?.isActive || !tracksCostBasis(account.accountType))
      return null;
    if (account.costBasis == null) return null;
    const total = sumBy(
      rows.filter((r) => r.row.performanceAccountId === id),
      (r) => r.row.amount,
    );
    // No positive money in the account's rows: none of the basis is this row's.
    if (!(total > 0)) return 0;
    return roundToCents(
      atMarketValue(toNumber(String(account.costBasis)), account.purchases) *
        (row.amount / total),
    );
  };
}
