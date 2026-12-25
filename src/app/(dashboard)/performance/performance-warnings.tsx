/** What the Performance page finds wrong in its own rows: basis left out, and balances that
 *  differ from the snapshot. */

import type { RouterOutputs } from "@/lib/trpc";
import { accountDisplayName, formatCurrency } from "@/lib/utils/format";
import {
  findBasisGaps,
  findMissingCostBasis,
} from "@/lib/pure/accounts/basis-consistency";
import { sumBy } from "@/lib/utils/math";
import type { MasterAccount } from "@/components/performance/types";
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
  const basisGaps = findBasisGaps(
    accountRows.flatMap((a) =>
      a.performanceAccountId === null
        ? []
        : a.basisByOwner.map((b) => ({
            performanceAccountId: a.performanceAccountId!,
            ownerPersonId: b.ownerPersonId,
            year: a.year,
            conversionBasis: b.conversionBasis,
            latestConversionYear: b.latestConversionYear,
          })),
    ),
  );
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
  const basisGapLabel = (g: (typeof basisGaps)[number]) => {
    const a = accountRows.find(
      (r) => r.performanceAccountId === g.performanceAccountId,
    );
    const owner = a?.basisByOwner.find(
      (b) => b.ownerPersonId === g.ownerPersonId,
    )?.ownerName;
    return a
      ? `${owner ? `${owner} — ` : ""}${accountDisplayName({
          institution: a.institution,
          // lint-violation-ok: passing accountLabel into the blessed accountDisplayName helper, not rendering it directly
          accountLabel: a.accountLabel,
          accountType: a.accountType,
        })}`
      : "An account";
  };

  return (
    <>
      {/* Roth conversion basis entered on a later year but not its own */}
      {basisGaps.length > 0 && (
        <div className="mb-3 rounded-md border border-amber-400/60 bg-amber-50/40 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
          {basisGaps.map((g) => (
            <p key={`${g.performanceAccountId}-${g.ownerPersonId}-${g.year}`}>
              {basisGapLabel(g)}: {g.year} conversion basis is{" "}
              {formatCurrency(g.recorded)}, but {g.fromYear} says the latest
              conversion was in {g.year} with {formatCurrency(g.expected)} —{" "}
              {g.year}&apos;s row is probably missing it. Turn on the Basis
              columns and fix their line on the {g.year} row.
            </p>
          ))}
        </div>
      )}

      {/* Brokerages with money and no cost basis entered */}
      {missingCostBasis.length > 0 && (
        <div className="mb-3 rounded-md border border-amber-400/60 bg-amber-50/40 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
          {missingCostBasis.map(({ account, balance }) => (
            <p key={account.id}>
              {accountDisplayName(account)} holds {formatCurrency(balance)} with
              no cost basis entered, so projections tax everything drawn from it
              as capital gains. Turn on the Basis columns and enter what you
              paid on its {currentYear} row.
            </p>
          ))}
        </div>
      )}

      {/* Ending balance consistency warning */}
      {balanceMismatch && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-orange-400/60 bg-orange-50/40 px-3 py-2 text-xs text-orange-800 dark:bg-orange-950/20 dark:text-orange-300">
          <svg
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 flex-shrink-0 text-orange-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            />
          </svg>
          <span>
            <span className="font-semibold">{BALANCE_MISMATCH_LABEL}</span>{" "}
            {balanceMismatchSays(
              formatCurrency(balanceMismatch.perfTotal),
              formatCurrency(balanceMismatch.snapTotal),
              formatCurrency(Math.abs(balanceMismatch.delta)),
            )}
          </span>
        </div>
      )}
    </>
  );
}
