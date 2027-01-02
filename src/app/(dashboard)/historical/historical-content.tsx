"use client";

/** Shows historical year-end net worth and account balances with trend charts and annual growth metrics. */

import { useContext, useState } from "react";
import dynamic from "next/dynamic";
import { Skeleton, SkeletonChart } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { YearBadge } from "@/components/historical/year-badge";
import { trpc } from "@/lib/trpc";
import { WAITS_FOR_REFRESH } from "@/lib/refresh-after-save";
import { HouseholdZone } from "@/lib/context/household-day";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { calendarDayIn } from "@/lib/utils/calendar-date";
import { parseLocalDateOnly } from "@/lib/utils/date";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, Metric } from "@/components/ui/card";
import {
  currencyOrDash,
  formatCurrency,
  formatDate,
  formatPercent,
} from "@/lib/utils/format";
import { enteredCash } from "@/lib/pure/net-worth/net-worth";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { EMPTY_PAGE_LINKS } from "@/lib/config/display-labels/empty-pages";
import { HelpTip } from "@/components/ui/help-tip";
import {
  HISTORICAL_COLUMN_GROUPS as COLUMN_GROUPS,
  HISTORICAL_TIPS,
  endBalanceNewerSays,
} from "@/lib/config/display-labels/historical";
import { ScrollEdges } from "@/components/ui/scroll-edges";
import { Tooltip } from "@/components/ui/tooltip";
// JobsSettings renders salary trend charts so it carries the recharts payload;
// loads on historical page mount instead of bundling into the page chunk.
const JobsSettings = dynamic(
  () =>
    import("@/components/historical/jobs").then((m) => ({
      default: m.JobsSettings,
    })),
  { loading: () => <SkeletonChart />, ssr: false },
);
import {
  getAllCategories,
  ACCOUNT_TYPE_CONFIG,
} from "@/lib/config/account-types";
import Link from "next/link";
import { WarningBox } from "@/components/ui/warning-lines";
import {
  ColHeader,
  StickyLeftHeader,
  StickyLeftCell,
  YEAR_COLUMN,
  NumCell,
  NoteableValue,
  ReadOnlyLineItemCell,
  PerfDetailCell,
  EditableCell,
  EditableRateCell,
  changeColor,
} from "@/components/historical/cells";
import type { HIItem, OAItem } from "@/components/historical/cells";
import { PayCells, type PayEditing } from "@/components/historical/pay-cells";
import { useYearEndTargetingInput } from "@/lib/hooks/use-year-end-targeting";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import {
  withNetWorthChanges,
  type NetWorthChange,
} from "@/lib/pure/net-worth/year-end-change";

const ALL_portfolioBreakdownCols = getAllCategories().map((cat) => ({
  key: cat,
  label: ACCOUNT_TYPE_CONFIG[cat].displayLabel,
}));

type ColumnGroup = keyof typeof COLUMN_GROUPS;

// Fields editable on the historical page (income/tax + otherLiabilities only — assets moved to Assets page)
const EDITABLE_FIELDS = new Set([
  "grossIncome",
  "combinedAgi",
  "ssaEarnings",
  "effectiveTaxRate",
  "taxesPaid",
  "propertyTaxes",
  "otherLiabilities",
]);
const NOT_EDITABLE = new Set<string>();

export function HistoricalContent() {
  const [showJobHistory, setShowJobHistory] = useState(false);
  const [hiddenGroups, setHiddenGroups] = useState<Set<ColumnGroup>>(new Set());
  const targeting = useYearEndTargetingInput();
  const summary = trpc.historical.computeSummary.useQuery(targeting);
  const { data } = summary;

  const updateMutation = trpc.historical.update.useMutation(WAITS_FOR_REFRESH);
  const upsertNoteMutation =
    trpc.historical.upsertNote.useMutation(WAITS_FOR_REFRESH);
  // Each person's salary and bonus for a year have their own table.
  const upsertSalaryMutation =
    trpc.historical.upsertSalary.useMutation(WAITS_FOR_REFRESH);

  const toggleGroup = (group: ColumnGroup) => {
    setHiddenGroups((prev) => {
      const next = new Set(prev);
      if (!next.delete(group)) next.add(group);
      return next;
    });
  };

  if (queryPending(summary)) {
    return (
      <QueryBoundary
        query={summary}
        what="historical data"
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-1/3" />
            <SkeletonChart height={256} />
          </div>
        }
      />
    );
  }

  const payEditing: PayEditing = {
    personIdByName: data?.personIdByName ?? {},
    notes: data?.notes ?? {},
    onSavePay: (personId, year, pay) =>
      upsertSalaryMutation.mutate({ personId, year, ...pay }),
    onUpsertNote: (year, field, note) =>
      upsertNoteMutation.mutate({ year, field, note }),
    isSaving:
      updateMutation.isPending ||
      upsertNoteMutation.isPending ||
      upsertSalaryMutation.isPending,
  };
  // Jobs are added here, so both reach them with no history yet.
  const jobHistoryButton = (
    <Button
      variant="secondary"
      onClick={() => setShowJobHistory(!showJobHistory)}
    >
      {showJobHistory ? "Hide" : "Show"} Job History
    </Button>
  );
  const jobHistory = showJobHistory && (
    <div className="mb-6">
      <JobsSettings />
    </div>
  );

  if (!data || data.history.length === 0) {
    return (
      <div>
        <PageHeader title="Historical">{jobHistoryButton}</PageHeader>
        {jobHistory}
        <EmptyState
          message="No historical data available yet."
          link={EMPTY_PAGE_LINKS.snapshot}
        />
      </div>
    );
  }

  const { history } = data;
  const sorted = withNetWorthChanges(history).sort((a, b) => b.year - a.year);
  const latest = sorted[0]!;
  const earliest = sorted[sorted.length - 1]!;
  const totalGrowth = earliest.changeToLatest;
  const peopleNames = Array.from(
    new Set(history.flatMap((h) => Object.keys(h.salaryDetails))),
  );

  return (
    <div>
      <PageHeader title="Historical">
        <ButtonLink href="/historical/compare" variant="secondary" size="sm">
          Compare Years
        </ButtonLink>
        {jobHistoryButton}
      </PageHeader>
      <StoredDataNotes notes={data.payNotes} />
      {jobHistory}

      <WarningBox warnings={data.warnings} className="mb-6" />
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card
          title={
            <>
              Current Net Worth{" "}
              <HelpTip text={HISTORICAL_TIPS.currentNetWorth} />
            </>
          }
        >
          <Metric
            value={formatCurrency(latest.netWorth)}
            label={`${latest.year}${latest.isCurrent ? " (YTD)" : ""}`}
          />
        </Card>
        <Card
          title={
            <>
              Total Growth <HelpTip text={HISTORICAL_TIPS.totalGrowth} />
            </>
          }
        >
          <Metric
            value={formatCurrency(totalGrowth)}
            label={`Since ${earliest.year}`}
            trend={{
              value: formatCurrency(totalGrowth),
              isPositive: totalGrowth >= 0,
            }}
          />
        </Card>
        <Card
          title={
            <>
              Years Tracked <HelpTip text={HISTORICAL_TIPS.yearsTracked} />
            </>
          }
        >
          <Metric value={String(sorted.length)} label="Year-end snapshots" />
        </Card>
      </div>
      <Card
        title="Year-End History"
        className="mb-6"
        headerRight={
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.entries(COLUMN_GROUPS) as [ColumnGroup, string][]).map(
              ([key, label]) => (
                <button
                  key={key}
                  onClick={() => toggleGroup(key)}
                  className={`text-caption rounded px-2 py-0.5 font-medium transition-colors ${
                    hiddenGroups.has(key)
                      ? "bg-surface-elevated text-faint border-default border"
                      : "bg-surface-elevated border border-blue-500/30 text-blue-600"
                  }`}
                >
                  {label}
                </button>
              ),
            )}
          </div>
        }
      >
        <HistoricalTable
          rows={sorted}
          peopleNames={peopleNames}
          hiddenGroups={hiddenGroups}
          onSave={(year, fields) => updateMutation.mutate({ year, fields })}
          payEditing={payEditing}
        />
      </Card>
    </div>
  );
}

// Historical Table

type HistoricalRow = {
  year: number;
  isCurrent: boolean;
  /** The year that just ended, until it is closed. */
  notClosed?: true;
  netWorth: number;
  portfolioTotal: number;
  portfolioByType: Record<string, number>;
  perfBeginningBalance: number | null;
  perfContributions: number | null;
  perfEmployerMatch: number | null;
  perfGainLoss: number | null;
  perfEndingBalance: number | null;
  perfReturnPct: number | null;
  perfByAccount: {
    label: string;
    accountType: string;
    beginningBalance: number;
    contributions: number;
    employerMatch: number;
    gainLoss: number;
    endingBalance: number;
  }[];
  perfLastUpdated: string | null;
  snapshotDate: string | null;
  cash: number;
  cashEntered: boolean;
  houseValue: number;
  otherAssets: number;
  homeImprovements: number;
  homeImprovementItems: HIItem[];
  otherAssetItems: OAItem[];
  mortgageBalance: number;
  otherLiabilities: number;
  grossIncome: number | null;
  combinedAgi: number | null;
  ssaEarnings: number | null;
  effectiveTaxRate: number | null;
  taxesPaid: number | null;
  propertyTaxes: number | null;
  propertyTaxFromHouse: boolean;
  salaryDetails: Record<string, { base: number; bonus: number; total: number }>;
};

/** A column group heading's link to the page that manages its figures. */
function ColumnGroupLink({ href, title }: { href: string; title: string }) {
  return (
    <Link
      href={href}
      className="text-blue-600 hover:text-blue-700"
      title={title}
    >
      <svg
        aria-hidden="true"
        className="h-3 w-3"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
        />
      </svg>
    </Link>
  );
}

function HistoricalTable({
  rows,
  peopleNames,
  hiddenGroups,
  onSave,
  payEditing,
}: {
  rows: (HistoricalRow & NetWorthChange)[];
  peopleNames: string[];
  hiddenGroups: Set<ColumnGroup>;
  onSave: (year: number, fields: Record<string, number | null>) => void;
  payEditing: PayEditing;
}) {
  const { notes, onUpsertNote, isSaving } = payEditing;
  const showNW = !hiddenGroups.has("netWorth");
  const showPerf = !hiddenGroups.has("performance");
  const showPortfolio = !hiddenGroups.has("portfolio");
  const showAssets = !hiddenGroups.has("assets");
  const showLiab = !hiddenGroups.has("liabilities");
  const showIncome = !hiddenGroups.has("incomeTax");
  const showSalary = !hiddenGroups.has("salary") && peopleNames.length > 0;
  const admin = isAdmin(useUser()); // every save here is admin-only

  // Only show portfolio breakdown columns that have data in at least one year
  const portfolioBreakdownCols = ALL_portfolioBreakdownCols.filter((col) =>
    rows.some((row) => (row.portfolioByType[col.key] ?? 0) !== 0),
  );

  // Current-year row for performance"last updated" display
  const currentRow = rows.find((r) => r.isCurrent);
  const perfLastUpdatedDisplay = currentRow?.perfLastUpdated
    ? formatDate(currentRow.perfLastUpdated, "monthDay")
    : null;
  const zone = useContext(HouseholdZone);
  const updatedDay = currentRow?.perfLastUpdated
    ? calendarDayIn(parseLocalDateOnly(currentRow.perfLastUpdated), zone)
    : null;
  // No accounts here until someone types into the year's records.
  const endBalanceTip =
    currentRow?.snapshotDate &&
    updatedDay &&
    currentRow.snapshotDate > updatedDay &&
    currentRow.perfByAccount.length > 0
      ? endBalanceNewerSays(currentRow.snapshotDate, updatedDay)
      : undefined;

  return (
    <ScrollEdges fadeBelow="lg">
      <table className="w-full border-collapse text-xs whitespace-nowrap">
        <thead>
          {/* Group headers — sticky Year, then scrollable groups */}
          <tr className="border-strong border-b">
            <th
              className={`${YEAR_COLUMN} border-strong z-20 border-r px-1 py-1`}
            />
            {showNW && (
              <th
                className="text-faint border-l px-1 py-1 text-center font-medium"
                colSpan={3}
              >
                <span className="inline-flex items-center gap-1">
                  Net Worth
                  <ColumnGroupLink
                    href="/networth"
                    title="View Net Worth page"
                  />
                </span>
              </th>
            )}
            {showPerf && (
              <th
                className="text-faint border-l px-1 py-1 text-center font-medium"
                colSpan={6}
              >
                <span className="inline-flex items-center gap-1">
                  Performance
                  {perfLastUpdatedDisplay && (
                    <span className="text-micro text-faint ml-1 font-normal">
                      (updated {perfLastUpdatedDisplay})
                    </span>
                  )}
                  <ColumnGroupLink
                    href="/brokerage"
                    title="View Performance page"
                  />
                </span>
              </th>
            )}
            {showPortfolio && (
              <th
                className="text-faint border-l px-1 py-1 text-center font-medium"
                colSpan={1 + portfolioBreakdownCols.length}
              >
                <span className="inline-flex items-center gap-1">
                  Investment Breakdown
                  <ColumnGroupLink
                    href="/brokerage"
                    title="View Portfolio page"
                  />
                </span>
              </th>
            )}
            {showAssets && (
              <th
                className="text-faint border-l px-1 py-1 text-center font-medium"
                colSpan={4}
              >
                <span className="inline-flex items-center gap-1">
                  Assets
                  <ColumnGroupLink
                    href="/assets"
                    title="Manage on Assets page"
                  />
                </span>
              </th>
            )}
            {showLiab && (
              <th
                className="text-faint border-l px-1 py-1 text-center font-medium"
                colSpan={2}
              >
                <span className="inline-flex items-center gap-1">
                  Liabilities
                  <ColumnGroupLink
                    href="/liabilities"
                    title="Manage on Liabilities page"
                  />
                </span>
              </th>
            )}
            {showIncome && (
              <th
                className="text-faint border-l px-1 py-1 text-center font-medium"
                colSpan={6}
              >
                <span className="inline-flex items-center gap-1">
                  Income & Tax
                  <ColumnGroupLink
                    href="/paycheck"
                    title="View Paycheck page"
                  />
                </span>
              </th>
            )}
            {showSalary && (
              <th
                className="text-faint border-l px-1 py-1 text-center font-medium"
                colSpan={peopleNames.length}
              >
                <span className="inline-flex items-center gap-1">
                  Salary
                  <ColumnGroupLink
                    href="/paycheck"
                    title="View Paycheck page"
                  />
                </span>
              </th>
            )}
            {showSalary && (
              <th
                className="text-faint border-l px-1 py-1 text-center font-medium"
                colSpan={peopleNames.length}
              >
                Gross Bonus
              </th>
            )}
          </tr>
          {/* Column headers — sticky Year, then scrollable */}
          <tr className="border-b">
            <StickyLeftHeader borderRight>Year</StickyLeftHeader>
            {showNW && (
              <>
                <ColHeader border>Net Worth</ColHeader>
                <ColHeader>$ Chg</ColHeader>
                <ColHeader>% Chg</ColHeader>
              </>
            )}
            {showPerf && (
              <>
                <ColHeader border>Beg Bal</ColHeader>
                <ColHeader>Total Contributions</ColHeader>
                <ColHeader>Employer Match</ColHeader>
                <ColHeader>Gain/Loss</ColHeader>
                <ColHeader>End Bal</ColHeader>
                <ColHeader>Return %</ColHeader>
              </>
            )}
            {showPortfolio && (
              <>
                <ColHeader border>Investments</ColHeader>
                {portfolioBreakdownCols.map((col) => (
                  <ColHeader key={col.key}>{col.label}</ColHeader>
                ))}
              </>
            )}
            {showAssets && (
              <>
                <ColHeader border>Cash</ColHeader>
                <ColHeader>House</ColHeader>
                <ColHeader>Home Imp</ColHeader>
                <ColHeader>Other</ColHeader>
              </>
            )}
            {showLiab && (
              <>
                <ColHeader border>Mortgage</ColHeader>
                <ColHeader>Other</ColHeader>
              </>
            )}
            {showIncome && (
              <>
                <ColHeader border>Gross</ColHeader>
                <ColHeader>AGI</ColHeader>
                <ColHeader>SSA</ColHeader>
                <ColHeader>Taxes</ColHeader>
                <ColHeader>Eff Rate</ColHeader>
                <ColHeader>Prop Tax</ColHeader>
              </>
            )}
            {showSalary &&
              peopleNames.map((name, index) => (
                <ColHeader key={`salary-${name}`} border={index === 0}>
                  {name}
                </ColHeader>
              ))}
            {showSalary &&
              peopleNames.map((name, index) => (
                <ColHeader key={`bonus-${name}`} border={index === 0}>
                  {name}
                </ColHeader>
              ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { change: dollarChange, changePercent: percentChange } = row;
            const readOnly = !admin || row.isCurrent || row.notClosed === true;
            return (
              <tr
                key={row.year}
                className={`border-subtle hover:bg-surface-sunken/50 border-b print:break-inside-avoid ${
                  row.isCurrent ? "bg-blue-50/30" : ""
                }`}
              >
                <StickyLeftCell borderRight>
                  <span className="font-medium">{row.year}</span>
                  <YearBadge {...row} />
                </StickyLeftCell>
                {/* Net Worth group — scrollable, toggleable */}
                {showNW && (
                  <>
                    <td className="border-l px-1.5 py-1.5 text-right font-semibold">
                      <NoteableValue
                        year={row.year}
                        field="netWorth"
                        notes={notes}
                        onUpsertNote={onUpsertNote}
                        isCurrent={readOnly}
                      >
                        <Tooltip
                          side="bottom"
                          maxWidth={300}
                          lines={[
                            `Investments: ${formatCurrency(row.portfolioTotal)}`,
                            `Cash: ${currencyOrDash(enteredCash(row))}`,
                            `House: ${formatCurrency(row.houseValue)}`,
                            ...(row.otherAssets > 0
                              ? [
                                  `Other Assets: ${formatCurrency(row.otherAssets)}`,
                                ]
                              : []),
                            `Mortgage: -${formatCurrency(row.mortgageBalance)}`,
                            ...(row.otherLiabilities > 0
                              ? [
                                  `Other Liabilities: -${formatCurrency(row.otherLiabilities)}`,
                                ]
                              : []),
                          ]}
                        >
                          <span className="border-strong cursor-help border-b border-dotted">
                            {formatCurrency(row.netWorth)}
                          </span>
                        </Tooltip>
                      </NoteableValue>
                    </td>
                    <td
                      className={`px-1.5 py-1.5 text-right ${changeColor(dollarChange)}`}
                    >
                      {dollarChange !== null
                        ? `${dollarChange >= 0 ? "+" : ""}${formatCurrency(dollarChange)}`
                        : "\u2014"}
                    </td>
                    <td
                      className={`px-1.5 py-1.5 text-right ${changeColor(percentChange)}`}
                    >
                      {percentChange !== null
                        ? `${percentChange >= 0 ? "+" : ""}${formatPercent(percentChange, 1)}`
                        : "\u2014"}
                    </td>
                  </>
                )}
                {/* Performance */}
                {showPerf && (
                  <>
                    <PerfDetailCell
                      value={row.perfBeginningBalance}
                      accounts={row.perfByAccount}
                      field="beginningBalance"
                      border
                    />
                    <PerfDetailCell
                      value={row.perfContributions}
                      accounts={row.perfByAccount}
                      field="contributions"
                    />
                    <PerfDetailCell
                      value={row.perfEmployerMatch}
                      accounts={row.perfByAccount}
                      field="employerMatch"
                    />
                    <PerfDetailCell
                      value={row.perfGainLoss}
                      accounts={row.perfByAccount}
                      field="gainLoss"
                      change
                    />
                    <PerfDetailCell
                      value={row.perfEndingBalance}
                      accounts={row.perfByAccount}
                      field="endingBalance"
                      tip={row.isCurrent ? endBalanceTip : undefined}
                    />
                    <td className="px-1.5 py-1.5 text-right">
                      {row.perfReturnPct !== null
                        ? formatPercent(row.perfReturnPct, 1)
                        : "\u2014"}
                    </td>
                  </>
                )}
                {/* Portfolio Breakdown */}
                {showPortfolio && (
                  <>
                    <td className="border-l px-1.5 py-1.5 text-right font-semibold">
                      {row.perfByAccount.length > 0 ? (
                        <Tooltip
                          side="bottom"
                          maxWidth={400}
                          lines={row.perfByAccount
                            .filter((a) => a.endingBalance !== 0)
                            .sort((a, b) => b.endingBalance - a.endingBalance)
                            .map(
                              (a) =>
                                `${a.label}: ${formatCurrency(a.endingBalance)}`,
                            )}
                        >
                          <span className="border-strong cursor-help border-b border-dotted">
                            {formatCurrency(row.portfolioTotal)}
                          </span>
                        </Tooltip>
                      ) : (
                        formatCurrency(row.portfolioTotal)
                      )}
                    </td>
                    {portfolioBreakdownCols.map((col) => {
                      const val = row.portfolioByType[col.key] ?? 0;
                      const lines = row.perfByAccount
                        .filter(
                          (a) =>
                            a.accountType === col.key && a.endingBalance !== 0,
                        )
                        .sort((a, b) => b.endingBalance - a.endingBalance)
                        .map(
                          (a) =>
                            `${a.label}: ${formatCurrency(a.endingBalance)}`,
                        );
                      if (lines.length > 0) {
                        return (
                          <td
                            key={col.key}
                            className="px-1.5 py-1.5 text-right"
                          >
                            <Tooltip lines={lines} side="bottom" maxWidth={400}>
                              <span className="border-strong cursor-help border-b border-dotted">
                                {formatCurrency(val)}
                              </span>
                            </Tooltip>
                          </td>
                        );
                      }
                      return <NumCell key={col.key} value={val} />;
                    })}
                  </>
                )}
                {/* Assets — read-only, managed on Assets page */}
                {showAssets && (
                  <>
                    <NumCell value={enteredCash(row)} border />
                    <NumCell value={row.houseValue} />
                    <ReadOnlyLineItemCell
                      value={row.homeImprovements}
                      items={row.homeImprovementItems}
                      year={row.year}
                      type="homeImprovement"
                      notes={notes}
                      onUpsertNote={onUpsertNote}
                      isCurrent={readOnly}
                    />
                    <ReadOnlyLineItemCell
                      value={row.otherAssets}
                      items={row.otherAssetItems.map((i, index) => ({
                        id: index,
                        year: row.year,
                        description: i.name,
                        cost: i.value,
                        note: i.note,
                      }))}
                      year={row.year}
                      type="otherAsset"
                      notes={notes}
                      onUpsertNote={onUpsertNote}
                      isCurrent={readOnly}
                    />
                  </>
                )}
                {/* Liabilities */}
                {showLiab && (
                  <>
                    <NumCell value={row.mortgageBalance} border red />
                    <EditableCell
                      value={row.otherLiabilities}
                      field="otherLiabilities"
                      year={row.year}
                      isCurrent={readOnly}
                      onSave={onSave}
                      isSaving={isSaving}
                      red
                      notes={notes}
                      onUpsertNote={onUpsertNote}
                      editableFields={EDITABLE_FIELDS}
                    />
                  </>
                )}
                {showIncome && (
                  <>
                    <EditableCell
                      value={row.grossIncome}
                      field="grossIncome"
                      year={row.year}
                      isCurrent={readOnly}
                      onSave={onSave}
                      onClear={() => onSave(row.year, { grossIncome: null })}
                      isSaving={isSaving}
                      border
                      notes={notes}
                      onUpsertNote={onUpsertNote}
                      editableFields={EDITABLE_FIELDS}
                      tooltipLines={Object.entries(row.salaryDetails)
                        .sort(([a], [b]) => a.localeCompare(b))
                        .map(([name, d]) =>
                          d.bonus > 0
                            ? `${name}: ${formatCurrency(d.base)} + ${formatCurrency(d.bonus)} bonus = ${formatCurrency(d.total)}`
                            : `${name}: ${formatCurrency(d.base)}`,
                        )}
                    />
                    <EditableCell
                      value={row.combinedAgi}
                      field="combinedAgi"
                      year={row.year}
                      isCurrent={readOnly}
                      onSave={onSave}
                      isSaving={isSaving}
                      notes={notes}
                      onUpsertNote={onUpsertNote}
                      editableFields={EDITABLE_FIELDS}
                    />
                    <EditableCell
                      value={row.ssaEarnings}
                      field="ssaEarnings"
                      year={row.year}
                      isCurrent={readOnly}
                      onSave={onSave}
                      isSaving={isSaving}
                      notes={notes}
                      onUpsertNote={onUpsertNote}
                      editableFields={EDITABLE_FIELDS}
                    />
                    <EditableCell
                      value={row.taxesPaid}
                      field="taxesPaid"
                      year={row.year}
                      isCurrent={readOnly}
                      onSave={onSave}
                      isSaving={isSaving}
                      red
                      notes={notes}
                      onUpsertNote={onUpsertNote}
                      editableFields={EDITABLE_FIELDS}
                    />
                    <EditableRateCell
                      value={row.effectiveTaxRate}
                      field="effectiveTaxRate"
                      year={row.year}
                      isCurrent={readOnly}
                      onSave={onSave}
                      isSaving={isSaving}
                      notes={notes}
                      onUpsertNote={onUpsertNote}
                    />
                    <EditableCell
                      value={row.propertyTaxes}
                      field="propertyTaxes"
                      year={row.year}
                      isCurrent={readOnly}
                      onSave={onSave}
                      isSaving={isSaving}
                      red
                      notes={notes}
                      onUpsertNote={onUpsertNote}
                      // An edit here would show nowhere: House's figure for the year is the one read.
                      editableFields={
                        row.propertyTaxFromHouse
                          ? NOT_EDITABLE
                          : EDITABLE_FIELDS
                      }
                    />
                  </>
                )}
                {showSalary && (
                  <PayCells
                    names={peopleNames}
                    year={row.year}
                    isCurrent={readOnly}
                    details={row.salaryDetails}
                    {...payEditing}
                  />
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollEdges>
  );
}
