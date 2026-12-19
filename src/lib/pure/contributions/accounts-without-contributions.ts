/** The active accounts no contribution pays, for the Projection's
 *  contributions table: each listed whole, once. */
import {
  type AccountCategory,
  type ParentCategory,
  isKnownCategory,
  moneyParent,
} from "@/lib/config/account-types";
import type { PortfolioTaxType } from "@/lib/config/enum-values";
import { taxTypesHeldBy } from "@/lib/config/tax-treatment-buckets";
import { portfolioAccountLabel } from "@/lib/pure/accounts/portfolio-labels";

type Labelled = Parameters<typeof portfolioAccountLabel>;
type LabelAccount = Labelled[0];
type LabelNames = NonNullable<Labelled[1]>;

/** A stored performance account: its label fields as portfolioAccountLabel
 *  reads them, its parent as moneyParent does. */
interface PerformanceAccount extends LabelAccount, LabelNames {
  id: number;
  isActive: boolean;
  ownerPersonId: number | null;
  parentCategory: Parameters<typeof moneyParent>[0];
  displayOrder: number;
}

/** A balance entry: its booked tax type and the accounts it holds. */
type HeldPart = {
  taxType: PortfolioTaxType;
  performanceAccountIds?: number[];
};

type AccountWithoutContributions = {
  performanceAccountId: number;
  accountDisplayName: string;
  category: AccountCategory;
  /** Null when the account's type and holdings name no one tax type. */
  taxType: PortfolioTaxType | null;
  parentCategory: ParentCategory;
  /** As `specOwners` gives a spec's: the one owner, or none for a joint account. */
  accountOwnerPersonIds: number[];
};

/** The tax type an account has: the one its type holds, else the one
 *  type all its held parts book to. */
function accountTaxType(
  category: AccountCategory,
  held: readonly PortfolioTaxType[],
): PortfolioTaxType | null {
  const types = taxTypesHeldBy(category);
  if (types.length === 1) return types[0]!;
  const kinds = new Set(held);
  return kinds.size === 1 ? [...kinds][0]! : null;
}

/** Every active account of a type this version knows that none of the
 *  shown contribution specs pays, in the accounts' display order. */
export function accountsWithoutContributions(
  accounts: Iterable<PerformanceAccount>,
  specs: readonly { performanceAccountIds: readonly number[] }[],
  heldByCategory: Readonly<Record<string, readonly HeldPart[]>>,
  peopleNames: Map<number, string>,
): AccountWithoutContributions[] {
  const paidAccountIds = new Set(specs.flatMap((s) => s.performanceAccountIds));
  const heldParts = Object.values(heldByCategory).flat();
  const ordered = [...accounts].sort(
    (a, b) => a.displayOrder - b.displayOrder || a.id - b.id,
  );
  const out: AccountWithoutContributions[] = [];
  for (const account of ordered) {
    const category = account.accountType;
    if (!account.isActive || paidAccountIds.has(account.id)) continue;
    if (!isKnownCategory(category)) continue;
    const held = heldParts
      .filter((p) => p.performanceAccountIds?.includes(account.id))
      .map((p) => p.taxType);
    out.push({
      performanceAccountId: account.id,
      accountDisplayName: portfolioAccountLabel(
        account,
        account,
        account.ownerPersonId,
        peopleNames,
      ),
      category,
      taxType: accountTaxType(category, held),
      parentCategory: moneyParent(account.parentCategory),
      accountOwnerPersonIds:
        account.ownerPersonId != null ? [account.ownerPersonId] : [],
    });
  }
  return out;
}
