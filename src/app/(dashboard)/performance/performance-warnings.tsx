/** What the Performance page finds wrong in its own rows: basis left out, and balances that
 *  differ from the snapshot. */

import type { RouterOutputs } from "@/lib/trpc";
import { accountDisplayName, formatCurrency } from "@/lib/utils/format";
import { findMissingCostBasis } from "@/lib/pure/accounts/basis-consistency";
import { sumBy } from "@/lib/utils/math";
import type { MasterAccount } from "@/components/performance/types";
import { Callout } from "@/components/ui/callout";
import {
  BALANCE_MISMATCH_LABEL,
  balanceMismatchSays,
} from "@/lib/config/display-labels/performance-tips";

type PerformanceWarningsProps = {
  data: Pick<
    RouterOutputs["performance"]["computeSummary"],
    "accountRows" | "balanceMismatch" | "currentYear"
  >;
  masterAccounts: MasterAccount[];
};

export function PerformanceWarnings({
  data: { accountRows, balanceMismatch, currentYear },
  masterAccounts,
}: PerformanceWarningsProps) {
  // Active brokerages holding money with no cost basis: the projection
  // taxes all of it as gains (0 also means "not entered"). Balance from
  // each account's latest year, so it holds before this year's row exists.
  const missingCostBasis = findMissingCostBasis(
    masterAccounts
      .filter((m) => m.isActive)
      .map((m) => {
        const rows = accountRows.filter((r) => r.performanceAccountId === m.id);
        const latest = Math.max(...rows.map((r) => r.year));
        return {
          account: m,
          category: m.accountType,
          balance: sumBy(
            rows.filter((r) => r.year === latest),
            (r) => r.endingBalance,
          ),
          costBasis: Number(m.costBasis ?? 0),
        };
      }),
  );

  return (
    <>
      {/* Brokerages with money and no cost basis entered */}
      {missingCostBasis.length > 0 && (
        <Callout tone="warn" className="mb-3">
          {missingCostBasis.map(({ account, balance }) => (
            <p key={account.id}>
              {accountDisplayName(account)} holds {formatCurrency(balance)} with
              no cost basis entered, so projections tax everything drawn from it
              as capital gains. Turn on the Basis columns and enter what you
              paid on its {currentYear} row.
            </p>
          ))}
        </Callout>
      )}

      {/* Ending balance consistency warning */}
      {balanceMismatch && (
        <Callout tone="warn" title={BALANCE_MISMATCH_LABEL} className="mb-3">
          {balanceMismatchSays(
            formatCurrency(balanceMismatch.perfTotal),
            formatCurrency(balanceMismatch.snapTotal),
            formatCurrency(Math.abs(balanceMismatch.delta)),
          )}
        </Callout>
      )}
    </>
  );
}
