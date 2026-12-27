/** Accounts whose type and saved balance's type differ, where only one keeps a cost basis: the
 *  balance counts as its own type, with no cost basis (`rowBasisOf`). */
import {
  getDisplayConfig,
  tracksCostBasis,
  type AccountCategory,
} from "@/lib/config/account-types";
import type { StoredAccountType } from "@/lib/config/account-types.types";
import { CONTRIBUTION_SETTINGS_PLACE } from "@/lib/config/contribution-settings-place";
import {
  projectedRowsByType,
  type TaxBucketSnapshotAccount,
} from "@/lib/pure/accounts/tax-buckets/tax-buckets";
import { accountDisplayName } from "@/lib/utils/account-name";
import { sumBy } from "@/lib/utils/math";

type NamedAccount = Parameters<typeof accountDisplayName>[0] & {
  id: number;
  isActive: boolean;
  accountType: StoredAccountType;
  ownerPersonId: number | null;
};

const typeName = (type: string) => getDisplayConfig(type).displayLabel;

function mismatchNote(name: string, type: string, saved: AccountCategory) {
  const [accountType, savedType] = [typeName(type), typeName(saved)];
  const counted = tracksCostBasis(saved)
    ? `counts it as ${savedType} with no cost basis, so everything drawn from it is taxed as a gain`
    : `counts it as ${savedType}, so its cost basis isn't counted`;
  return `${name} has the type ${accountType}, but its balance is saved as ${savedType}. Ledgr ${counted}. If ${savedType} is right, change the account's type to ${savedType} on ${CONTRIBUTION_SETTINGS_PLACE}.`;
}

/** One note per open account and saved type holding money, in the accounts' order. */
export function typeMismatchNotes(
  rows: readonly TaxBucketSnapshotAccount[],
  accounts: readonly NamedAccount[],
  people: readonly { id: number; name: string }[],
): string[] {
  const { known } = projectedRowsByType(rows);
  return accounts.flatMap((account) => {
    if (!account.isActive) return [];
    const own = known.filter((r) => r.row.performanceAccountId === account.id);
    const name = accountDisplayName(
      account,
      people.find((p) => p.id === account.ownerPersonId)?.name,
    );
    return [...new Set(own.map((r) => r.category))]
      .filter(
        (saved) =>
          tracksCostBasis(saved) !== tracksCostBasis(account.accountType) &&
          sumBy(
            own.filter((r) => r.category === saved),
            (r) => r.row.amount,
          ) >= 1,
      )
      .map((saved) => mismatchNote(name, account.accountType, saved));
  });
}
