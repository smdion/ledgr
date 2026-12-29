/** The limited-account scaling tag, live and on restore: an account with an IRS limit stored as
 *  "Scales with salary" becomes "Grows with limits", which is how it has always grown. */
// No import from migration-converters.ts, which registers this one.
import type { Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

/** The limited-account scaling tag. */
export const LIMITED_ACCOUNT_SCALING_TAG = "0015_v0124_limited_account_scaling";

const ACCOUNTS = "performance_accounts";
/** The account types with an IRS limit when this shipped. */
const LIMITED = ["401k", "403b", "ira", "hsa"];

// Gated on the value, which a converted account doesn't hold: a replay writes nothing.
export const LIMITED_ACCOUNT_SCALING_CONVERTER = {
  tables: [ACCOUNTS],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const updates: Update[] = rowsOf(tables, ACCOUNTS)
      .filter(
        (account) =>
          LIMITED.includes(String(account["account_type"])) &&
          account["contribution_scaling"] === "scales_with_salary",
      )
      .map((account) => ({
        table: ACCOUNTS,
        id: Number(account["id"]),
        set: { contribution_scaling: "fixed_amount" },
      }));
    return {
      updates,
      notes: [`${updates.length} accounts now set to grow with IRS limits`],
    };
  },
} as const;
