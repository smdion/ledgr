/** The Contributions page's account tables: a card for each person, and one for joint accounts. */

import React, { type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import {
  getPeriodSuffix,
  toContributionPeriod,
  type ContributionPeriod,
} from "@/components/contributions/contrib-period-toggle";
import { ScrollEdges } from "@/components/ui/scroll-edges";
import { TABLE_FIXED_CARD } from "@/components/ui/table-frame";
import { showsMatch } from "@/components/contributions/shown-people";
import {
  isNotRecorded,
  SoFarMoney,
} from "@/components/contributions/so-far-money";
import { categoriesWithIrsLimit } from "@/lib/config/account-types";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";
import type {
  AccountTypeSnapshot,
  PersonSnapshot,
} from "@/lib/pure/contributions/summary.types";
import { marksOfTotal } from "@/lib/pure/contributions/money-so-far";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { categoryChartHex } from "@/lib/utils/colors";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import type { AfterTaxPlan } from "@/lib/pure/contributions/after-tax-room";
import { AfterTaxRows } from "./after-tax-row";
import {
  PriorYearRow,
  priorYearFieldName,
  type PriorYearRowProps,
} from "./prior-year-row";

/** What a table shows: the view, the period, and its owner's paychecks this year. */
type View = { viewMode: ViewMode; period: ContributionPeriod; checks: number };
type Totals = { totalWithoutMatch: number; totalWithMatch: number };

/** An account table's card: its column heads, a row per account, and the totals. */
function AccountsCard({
  title,
  accounts,
  totals,
  totalNote,
  view: { checks, period, viewMode },
  children,
}: {
  title: ReactNode;
  /** What the totals add up. */
  accounts: readonly AccountTypeSnapshot[];
  totals: Totals;
  totalNote?: ReactNode;
  view: View;
  children: ReactNode;
}) {
  const { totalWithoutMatch, totalWithMatch } = totals;
  const money = (annual: number) =>
    formatCurrency(toContributionPeriod(annual, checks, period));
  const total = { soFar: marksOfTotal(accounts) };
  return (
    <Card title={title} className="mb-6">
      <ScrollEdges>
        <table className="w-full text-sm max-md:min-w-[38rem]">
          <thead>
            <tr className="text-muted border-b text-xs">
              <th className={`py-1 text-left font-normal ${TABLE_FIXED_CARD}`}>
                Account
              </th>
              <th className="py-1 pl-3 text-right font-normal">Employee</th>
              <th className="py-1 pl-3 text-right font-normal">Match</th>
              <th className="py-1 pl-3 text-right font-normal">Limit</th>
              <th className="w-48 py-1 pl-4 text-left font-normal">
                Utilization
              </th>
            </tr>
          </thead>
          <tbody>{children}</tbody>
          <tfoot>
            <tr className="border-t-2">
              <td className={`py-2 font-medium ${TABLE_FIXED_CARD}`}>Total</td>
              <td className="py-2 pl-3 text-right font-medium">
                <SoFarMoney card={total} viewMode={viewMode}>
                  {money(totalWithoutMatch)}
                </SoFarMoney>
              </td>
              <td className="py-2 pl-3 text-right font-medium text-emerald-600">
                {!isNotRecorded(total, viewMode) &&
                  money(totalWithMatch - totalWithoutMatch)}
              </td>
              {totalNote ?? <td colSpan={2} />}
            </tr>
          </tfoot>
        </table>
      </ScrollEdges>
    </Card>
  );
}

/** In place of a limit bar, where none is drawn. */
function NoLimitBar() {
  return <span className="text-muted text-xs">No limit</span>;
}

/** An account's name, own money and match; its row adds the limit and how full it is. */
function AccountCells({
  a,
  view: { viewMode, period, checks },
  children,
}: {
  a: AccountTypeSnapshot;
  view: View;
  children?: ReactNode;
}) {
  const money = (annual: number) =>
    formatCurrency(toContributionPeriod(annual, checks, period));
  return (
    <>
      <td className={`py-2 ${TABLE_FIXED_CARD}`}>
        <span className="flex items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: categoryChartHex(a.categoryKey, false) }}
          />
          <span>{a.accountType}</span>
          {children}
        </span>
      </td>
      <td className="py-2 pl-3 text-right">
        <SoFarMoney card={a} viewMode={viewMode}>
          {money(a.views[viewMode].employeeContrib)}
        </SoFarMoney>
      </td>
      <td className="py-2 pl-3 text-right">
        {showsMatch(a, viewMode) && !isNotRecorded(a, viewMode) ? (
          <span className="text-emerald-600">
            {money(a.views[viewMode].employerMatch)}
          </span>
        ) : (
          <span className="text-muted">—</span>
        )}
      </td>
    </>
  );
}

function PersonAccountRow({ a, view }: { a: AccountTypeSnapshot; view: View }) {
  const { preTax, taxFree } = a.taxSides[view.viewMode];
  const { fundingPct } = a.views[view.viewMode];
  // By type, not amount: $0 is a limit too (Medicare all year).
  const hasLimit = categoriesWithIrsLimit().some(
    (type) => type === a.categoryKey,
  );
  const limit = hasLimit ? a.limit : null;
  const utilPercent = fundingPct * 100;
  const barColor =
    utilPercent >= 95
      ? "bg-emerald-500"
      : utilPercent >= 80
        ? "bg-amber-500"
        : "bg-blue-500";
  return (
    <tr className="border-subtle border-b">
      <AccountCells a={a} view={view}>
        {preTax > 0 && taxFree > 0 && (
          <span className="text-muted text-xs">
            T:
            {formatPercent(preTax / (preTax + taxFree), 0)}
            /R:
            {formatPercent(taxFree / (preTax + taxFree), 0)}
          </span>
        )}
      </AccountCells>
      <td className="text-muted py-2 pl-3 text-right">
        {limit === null ? "—" : formatCurrency(limit)}
      </td>
      <td className="py-2 pl-4">
        {isNotRecorded(a, view.viewMode) ? null : limit !== null ? (
          <div className="flex items-center gap-2">
            <div className="bg-surface-elevated h-2 flex-1 overflow-hidden rounded-full">
              <div
                className={`h-full rounded-full ${barColor}`}
                style={{ width: `${Math.min(100, utilPercent)}%` }}
              />
            </div>
            <span className="text-muted w-10 text-right text-xs">
              {formatPercent(fundingPct, 0)}
            </span>
          </div>
        ) : (
          <NoLimitBar />
        )}
      </td>
    </tr>
  );
}

export function PersonAccountsCard({
  person,
  title,
  savingsRate,
  priorYear,
  afterTaxPlans,
  ...shown
}: Omit<View, "checks"> & {
  /** Every person's; the card shows its own. */
  afterTaxPlans: readonly AfterTaxPlan[];
  person: Pick<
    PersonSnapshot,
    "person" | "accountTypes" | "checksThisYear" | "totals"
  >;
  title: string;
  savingsRate: ReactNode;
  priorYear: Omit<PriorYearRowProps, "a" | "fieldName">;
}) {
  const view = { ...shown, checks: person.checksThisYear };
  return (
    <AccountsCard
      title={title}
      accounts={person.accountTypes}
      totals={person.totals.views[view.viewMode]}
      totalNote={
        <td colSpan={2} className="text-muted py-2 pl-3 text-right text-sm">
          {savingsRate}
        </td>
      }
      view={view}
    >
      {person.accountTypes.map((a) => (
        <React.Fragment key={a.groupKey}>
          <PersonAccountRow a={a} view={view} />
          {a.medicareNote && (
            <tr className="border-subtle border-b">
              <td colSpan={5} className="text-caption text-muted py-1">
                {a.medicareNote}
              </td>
            </tr>
          )}
          <PriorYearRow
            a={a}
            fieldName={priorYearFieldName(
              person.person.name,
              a,
              person.accountTypes,
            )}
            {...priorYear}
          />
        </React.Fragment>
      ))}
      <AfterTaxRows
        plans={afterTaxPlans.filter((p) => p.personId === person.person.id)}
        canEdit={priorYear.canEditPriorYear}
      />
    </AccountsCard>
  );
}

export function JointAccountsCard({
  accounts,
  totals,
  ...view
}: View & {
  accounts: AccountTypeSnapshot[];
  totals: Totals;
}) {
  const total = formatCurrency(
    toContributionPeriod(totals.totalWithMatch, view.checks, view.period),
  );
  return (
    <AccountsCard
      title={
        <>
          {JOINT_OWNER_LABEL} —{" "}
          <SoFarMoney
            card={{ soFar: marksOfTotal(accounts) }}
            viewMode={view.viewMode}
          >
            {total}
            {getPeriodSuffix(view.period)}
          </SoFarMoney>
        </>
      }
      accounts={accounts}
      totals={totals}
      view={view}
    >
      {accounts.map((a) => (
        <tr key={a.groupKey} className="border-subtle border-b">
          <AccountCells a={a} view={view} />
          <td className="text-muted py-2 pl-3 text-right">—</td>
          <td className="py-2 pl-4">
            <NoLimitBar />
          </td>
        </tr>
      ))}
    </AccountsCard>
  );
}
