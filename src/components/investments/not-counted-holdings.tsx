"use client";

/** What the Benchmarks mix leaves out: unlinked SimpleFIN accounts, linked ones whose funds aren't
 *  known, and holdings with no value. */
import { formatCurrency, formatNumber } from "@/lib/utils/format";
import { sumBy } from "@/lib/utils/math";
import { HOLDING_HISTORY_PLACE } from "@/lib/config/holding-history-place";
import { FocusLink } from "@/components/ui/focus-link";
import { SettingsLink } from "@/components/ui/settings-link";
import type { Overview } from "./fund-holding-row";

export function NotCountedHoldings({ data }: { data: Overview }) {
  return (
    <>
      {data.unlinkedAccounts.length > 0 && (
        <details className="text-caption text-faint mt-1">
          <summary className="cursor-pointer">
            Not counted: {data.unlinkedAccounts.length} SimpleFIN account
            {data.unlinkedAccounts.length === 1 ? "" : "s"} (
            {formatCurrency(
              data.unlinkedAccounts.reduce((s, a) => s + a.total, 0),
            )}
            ) not linked to any of your Ledgr accounts
          </summary>
          <p className="mt-1">
            Only accounts linked to a Ledgr account count, so the same money is
            never counted twice — an unlinked feed is usually a duplicate or an
            old connection to an account that&apos;s already linked. If one is
            real money Ledgr doesn&apos;t track yet, link it in{" "}
            <SettingsLink tab="integrations" section="simplefin" />.
          </p>
          <ul className="mt-1 list-inside list-disc">
            {data.unlinkedAccounts.map((a) => (
              <li key={a.simplefinAccountId}>
                {a.label} ({formatCurrency(a.total)})
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.withoutHoldings.length > 0 && (
        <details className="text-caption text-faint mt-1">
          <summary className="cursor-pointer">
            Not counted: {data.withoutHoldings.length} account
            {data.withoutHoldings.length === 1 ? "" : "s"} (
            {formatCurrency(sumBy(data.withoutHoldings, (a) => a.total))}) with
            a balance but no list of funds
          </summary>
          <p className="mt-1">
            SimpleFIN sends what the account is worth, but not the funds in it.
            To count it here, enter its funds in{" "}
            <FocusLink focus={{ topic: "holdingHistory" }}>
              {HOLDING_HISTORY_PLACE}
            </FocusLink>
            .
          </p>
          <ul className="mt-1 list-inside list-disc">
            {data.withoutHoldings.map((a) => (
              <li key={a.simplefinAccountId}>
                {a.label} ({formatCurrency(a.total)})
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.unvalued.length > 0 && (
        <details className="text-caption text-faint mt-1">
          <summary className="cursor-pointer">
            Not counted: {data.unvalued.length} holding
            {data.unvalued.length === 1 ? "" : "s"} with no price and no
            reported value
          </summary>
          <ul className="mt-1 list-inside list-disc">
            {data.unvalued.map((h) => (
              <li key={`${h.simplefinAccountId}-${h.securityId}`}>
                {h.symbol ?? h.name} in {h.label} ({formatNumber(h.shares)}{" "}
                shares): value missing
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
