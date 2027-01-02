"use client";

/** Closing a year, step 4: everything the close records, read over before it is saved. */

import type { ReactNode } from "react";
import Link from "next/link";
import { accountDisplayName, formatCurrency } from "@/lib/utils/format";
import { describeCheck, PERF_FIELD_HELP } from "@/lib/config/performance-help";
import {
  isRollupCategory,
  PERF_CATEGORY_DISPLAY_ORDER,
  PERF_CATEGORY_RETIREMENT,
  performanceCategoryLabel,
} from "@/lib/config/display-labels";
import { netWorthLabel } from "@/lib/config/close-year-words";
import { openChecks } from "@/lib/pure/investments/performance-checks";
import { netWorthOf } from "@/lib/pure/net-worth/net-worth";
import { sumBy } from "@/lib/utils/math";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { LINK_CLASS } from "@/components/ui/settings-link";
import { WarningBox } from "@/components/ui/warning-lines";
import type { AccountRow, AnnualRow, CategoryAnnualRow } from "./types";
import { RowDifferences } from "./row-difference";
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
function figuresToLookAt(accounts: AccountRow[]) {
  return accounts
    .map((a) => ({
      a,
      open: openChecks(a.checks),
      estimated: a.estimatedFields ?? [],
    }))
    .filter((x) => x.open.length > 0 || x.estimated.length > 0);
}

function FiguresToLookAt({
  accounts,
  year,
}: {
  accounts: AccountRow[];
  year: number;
}) {
  const toLookAt = figuresToLookAt(accounts);
  if (toLookAt.length === 0) return null;
  return (
    <Callout tone="warn" title={`Before you close ${year}: figures to look at`}>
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
        Go back to step 2 to fix them. Or close {year} as it is.
      </p>
    </Callout>
  );
}

const tone = (amount: number) => (amount < 0 ? "text-red-600" : "text-primary");

/** A column per category; on a phone, one category after another. */
function CategoryTotals({ rows }: { rows: CategoryAnnualRow[] }) {
  return (
    <>
      <table className="hidden w-full text-sm sm:table">
        <thead>
          <tr className="border-b">
            <th className="text-muted py-2 pr-4 text-left font-medium">
              Field
            </th>
            {rows.map((row) => (
              <th
                key={row.category}
                className="text-muted px-3 py-2 text-right font-medium"
              >
                {performanceCategoryLabel(row.category)}
                <UncountedNote row={row} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FIELDS.map(({ key, label }) => (
            <tr key={key} className="border-subtle border-b">
              <td className="text-muted py-1.5 pr-4 font-medium">{label}</td>
              {rows.map((row) => (
                <td
                  key={row.category}
                  className={`px-3 py-1.5 text-right tabular-nums ${tone(row[key])}`}
                >
                  {formatCurrency(row[key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="space-y-4 sm:hidden">
        {rows.map((row) => (
          <section key={row.category}>
            <h3 className="border-b pb-1 text-sm font-semibold">
              {performanceCategoryLabel(row.category)}
              <UncountedNote row={row} />
            </h3>
            <AmountList
              items={FIELDS.map(({ key, label }) => [label, row[key]])}
            />
          </section>
        ))}
      </div>
    </>
  );
}

/** Labelled amounts, one to a line. */
function AmountList({ items }: { items: (readonly [string, number])[] }) {
  return (
    <dl className="text-sm">
      {items.map(([label, amount]) => (
        <div key={label} className="flex justify-between gap-3 py-1">
          <dt className="text-muted">{label}</dt>
          <dd className={`tabular-nums ${tone(amount)}`}>
            {formatCurrency(amount)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function CloseYearReview({
  year,
  over,
  rows,
  accounts,
  figures,
  warnings,
  simulationNotRun,
  isPending,
  refusal,
  back,
  onClose,
}: {
  year: number;
  over: boolean;
  rows: readonly AnnualRow[];
  /** The year's account rows. */
  accounts: AccountRow[];
  figures: {
    cash: number;
    houseValue: number;
    otherAssets: number;
    mortgageBalance: number;
    otherLiabilities: number;
    grossIncome: number | null;
  };
  /** Each loan and linked account the figures leave out. */
  warnings: readonly string[];
  /** The year's record would say the Simulation wasn't run. */
  simulationNotRun?: boolean;
  isPending: boolean;
  /** Why the server refused the last try. Shown here, because the window covers messages. */
  refusal: string | null;
  back: ReactNode;
  onClose: () => void;
}) {
  const portfolioTotal = sumBy(accounts, (a) => a.endingBalance);
  const { grossIncome } = figures;
  return (
    <div className="space-y-4">
      <p className="text-sm">
        Check these figures, then close {year}. To change one, go back to its
        step.
      </p>
      {simulationNotRun && (
        // A new tab: this window and what was typed in it stay as they are.
        <p className="text-sm">
          The Simulation hasn&apos;t run on these balances and settings, so{" "}
          {year}&apos;s record will say it wasn&apos;t run.{" "}
          <Link href="/retirement" target="_blank" className={LINK_CLASS}>
            Run it on the Retirement page (opens in a new tab)
          </Link>
        </p>
      )}
      <WarningBox warnings={warnings} />
      <RowDifferences accounts={accounts} />
      <FiguresToLookAt accounts={accounts} year={year} />
      <CategoryTotals rows={closingRows(rows, year)} />
      <section className="max-w-md">
        <AmountList
          items={[
            ["Accounts", portfolioTotal],
            ["Cash", figures.cash],
            ["Home value", figures.houseValue],
            ["Other assets", figures.otherAssets],
            ["Mortgage", 0 - figures.mortgageBalance],
            ["Other debts", 0 - figures.otherLiabilities],
          ]}
        />
        <p className="flex justify-between gap-3 border-t pt-2 font-semibold">
          <span>{netWorthLabel(year, over)}</span>
          <span className="tabular-nums">
            {formatCurrency(netWorthOf({ ...figures, portfolioTotal }))}
          </span>
        </p>
        <p className="text-muted mt-2 text-sm">
          Gross income:{" "}
          {grossIncome === null ? "not recorded" : formatCurrency(grossIncome)}
        </p>
      </section>
      <div className="bg-surface-primary sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t py-3">
        {refusal && (
          <p role="alert" className="w-full text-sm text-red-600">
            {refusal}
          </p>
        )}
        {back}
        <Button onClick={onClose} disabled={isPending}>
          {isPending ? "Closing..." : `Close ${year}`}
        </Button>
      </div>
    </div>
  );
}
