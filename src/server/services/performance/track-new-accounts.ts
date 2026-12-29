/** Balance rows typed for an account Ledgr may not track yet (New Snapshot's "+ Add account",
 *  first-time setup). */
import { TRPCError } from "@trpc/server";
import type {
  AccountCategory,
  ParentCategory,
} from "@/lib/config/account-types";
import { typedAccountRefusalText } from "@/lib/config/display-labels/typed-account";
import {
  trackedAccountOf,
  typedAccountRefusal,
} from "@/lib/pure/accounts/typed-account";
import { accountDisplayName } from "@/lib/utils/account-name";
import { listPerformanceAccounts } from "@/server/data/account-names";
import { categoryForNewAccount } from "@/server/services/household/category-for-new-account";
import {
  createPerformanceAccount,
  performanceAccountInput,
} from "@/server/services/performance/create-account";
import type { DbOrTx } from "@/lib/db";

type TypedRow = {
  institution: string;
  accountType: AccountCategory;
  ownerPersonId: number | null;
  parentCategory?: ParentCategory;
  performanceAccountId?: number | null;
  /** The row names an account: link the tracked one, or add it. */
  newAccount?: boolean;
};

/** The rows, each `newAccount` one linked to the tracked account it names, which is added when
 *  there is none. Two rows naming one account (its Traditional and Roth parts) share it. */
export async function linkNewAccounts<Row extends TypedRow>(
  tx: DbOrTx,
  rows: readonly Row[],
): Promise<Row[]> {
  if (!rows.some((row) => row.newAccount)) return [...rows];
  const accounts = await listPerformanceAccounts(tx);
  const linked: Row[] = [];
  for (const row of rows) {
    if (!row.newAccount) {
      linked.push(row);
      continue;
    }
    let account = trackedAccountOf(row, accounts);
    const refusal = account && typedAccountRefusal(row, account);
    if (account && refusal)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: typedAccountRefusalText(refusal, {
          name: accountDisplayName(account),
          category: account.parentCategory,
        }),
      });
    if (!account) {
      account = await createPerformanceAccount(
        tx,
        performanceAccountInput.parse({
          institution: row.institution,
          accountType: row.accountType,
          ownerPersonId: row.ownerPersonId,
          ownershipType: row.ownerPersonId === null ? "joint" : "individual",
          parentCategory: categoryForNewAccount(
            row.accountType,
            row.parentCategory,
          ),
        }),
      );
      accounts.push(account!);
    }
    linked.push({ ...row, performanceAccountId: account!.id });
  }
  return linked;
}
