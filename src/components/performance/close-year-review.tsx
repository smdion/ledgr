"use client";

/** Closing a year, its review: everything the close records, read over before it is saved. */

import { accountDisplayName, formatCurrency } from "@/lib/utils/format";
import { describeCheck, PERF_FIELD_HELP } from "@/lib/config/performance-help";
import {
  isRollupCategory,
  PERF_CATEGORY_DISPLAY_ORDER,
  PERF_CATEGORY_RETIREMENT,
} from "@/lib/config/display-labels";
import { openChecks } from "@/lib/pure/investments/performance-checks";
import type { AccountRow, AnnualRow, CategoryAnnualRow } from "./types";
import { UncountedNote } from "./uncounted-note";

/** The rows a close records: the year's account-type categories, in display order. */
export function closingRows(
  rows: readonly AnnualRow[],
  year: number,
): CategoryAnnualRow[] {
  const out: CategoryAnnualRow[] = [];
  for (const r of rows)
    // The Retirement check narrows the row's type; isRollupCategory leaves out Portfolio too.
    if (
      r.category !== PERF_CATEGORY_RETIREMENT &&
      r.year === year &&
      !isRollupCategory(r.category)
    )
      out.push(r);
  const order: readonly string[] = PERF_CATEGORY_DISPLAY_ORDER;
  return out.sort(
    (a, b) => order.indexOf(a.category) - order.indexOf(b.category),
  );
}

const FIELDS = [
  { key: "beginningBalance", label: "Beginning Balance" },
  { key: "totalContributions", label: "Total Contributions" },
  { key: "employerContributions", label: "Employer Match" },
  { key: "distributions", label: "Distributions" },
  { key: "rollovers", label: "Rollovers" },
  { key: "fees", label: "Fees" },
  { key: "yearlyGainLoss", label: "Gain/Loss" },
  { key: "endingBalance", label: "Ending Balance" },
  { key: "lifetimeGains", label: "Lifetime Gains" },
  { key: "lifetimeContributions", label: "Lifetime Contributions" },
  { key: "lifetimeMatch", label: "Lifetime Match" },
] as const;

/** Accounts with an open check or a figure still estimated. Closing
 *  doesn't clear estimate marks: only confirming them does. */
export function figuresToLookAt(accounts: AccountRow[]) {
  return accounts
    .map((a) => ({
      a,
      open: openChecks(a.checks),
      estimated: a.estimatedFields ?? [],
    }))
    .filter((x) => x.open.length > 0 || x.estimated.length > 0);
}

export function FiguresToLookAt({
  accounts,
  year,
}: {
  accounts: AccountRow[];
  year: number;
}) {
  const toLookAt = figuresToLookAt(accounts);
  if (toLookAt.length === 0) return null;
  return (
    <div className="mx-6 mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="font-semibold">
        Before you lock {year}: figures to look at
      </p>
      <ul className="mt-1 list-disc pl-5">
        {toLookAt.map(({ a, open, estimated }) => (
          <li key={a.id}>
            <span className="font-medium">
              {accountDisplayName({
                ...a,
                accountType: a.accountType ?? undefined,
              })}
            </span>
            :{" "}
            {[
              ...open.map((c) => describeCheck(c).title),
              estimated.length > 0 &&
                `still estimated: ${estimated
                  .map((f) => PERF_FIELD_HELP[f].label)
                  .join(", ")}`,
            ]
              .filter(Boolean)
              .join("; ")}
          </li>
        ))}
      </ul>
      <p className="mt-1">
        Fix them in the table, accept a gap that&apos;s on purpose, or confirm
        an estimate (click the mark next to the account). Once locked, a
        correction to {year} carries into later years.
      </p>
    </div>
  );
}

/** A column per category. */
export function CategoryTotals({ rows }: { rows: CategoryAnnualRow[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b">
          <th className="text-muted w-40 py-2 pr-4 text-left font-medium">
            Field
          </th>
          {rows.map((row) => (
            <th
              key={row.category}
              className="text-muted px-3 py-2 text-right font-medium"
            >
              {row.category}
              <UncountedNote row={row} />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {FIELDS.map(({ key, label }) => (
          <tr
            key={key}
            className={`border-subtle border-b ${key.startsWith("lifetime") ? "bg-surface-sunken" : ""}`}
          >
            <td className="text-muted py-2 pr-4 font-medium">{label}</td>
            {rows.map((row) => (
              <td
                key={row.category}
                className={`px-3 py-2 text-right ${row[key] < 0 ? "text-red-600" : "text-primary"}`}
              >
                {formatCurrency(row[key])}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
