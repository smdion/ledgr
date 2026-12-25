"use client";

/** Client content for the Expenses page — prefetched by page.tsx. */

import { useState, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import { SkeletonChart } from "@/components/ui/skeleton";
import { useToday } from "@/lib/hooks/use-today";
import { trpc } from "@/lib/trpc";
import { PageHeader } from "@/components/ui/page-header";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { Card, ProgressBar } from "@/components/ui/card";
import { ExpandRowButton } from "@/components/ui/expand-row-button";
import { FIGURE_TILE_BOX, FigureTile } from "@/components/ui/figure-tile";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  TableFrame,
  TABLE_HEAD_CELL,
  TABLE_ROW,
  TABLE_FIXED_CELL,
  TABLE_FIXED_NAME,
} from "@/components/ui/table-frame";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import { currentMonthKey } from "@/lib/utils/date-keys";
import { takeHomeInMonth } from "@/lib/pure/paycheck/monthly-take-home";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { useActiveContributionProfile } from "@/lib/hooks/use-active-contrib-profile";
import { useEffectiveProfileId } from "@/lib/hooks/use-effective-profile-id";
import { CardBoundary } from "@/components/dashboard/utils";
import { MerchantSearch } from "@/components/expenses/merchant-search";
// From config, never @/lib/budget-api: that barrel is server-only (DB, node:crypto).
import { YNAB_EXPENSE_EXCLUDED_GROUPS } from "@/lib/config/ynab";
import {
  EXPENSE_PIE_COLORS,
  essentialColor,
  discretionaryColor,
  overUnderTextColor,
  STATUS_COLORS,
} from "@/lib/utils/colors";
import { useEffectiveSalaryProfileId } from "@/lib/hooks/use-effective-salary-profile-id";
import { useBudgetProfilesList } from "@/lib/hooks/use-budget-profiles-list";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import {
  COMPARISON_PERIODS,
  COMPARISON_PERIOD_BUTTON,
  comparisonPeriodLabel,
  type ComparisonPeriod,
} from "@/lib/config/display-labels/expenses-comparison";
import { useActiveSalaryProfile } from "@/lib/hooks/use-active-salary-profile";

// Code-split the recharts chart row into one shared chunk loaded on mount.
// ssr:false because Recharts isn't SSR-friendly.
const BudgetVsActualBar = dynamic(
  () =>
    import("@/components/expenses/expenses-charts").then((m) => ({
      default: m.BudgetVsActualBar,
    })),
  { loading: () => <SkeletonChart />, ssr: false },
);
const SpendingPie = dynamic(
  () =>
    import("@/components/expenses/expenses-charts").then((m) => ({
      default: m.SpendingPie,
    })),
  { loading: () => <SkeletonChart />, ssr: false },
);

// ── Types ──

type ApiCategoryGroup = {
  id: string;
  name: string;
  categories: {
    id: string;
    name: string;
    budgeted: number;
    activity: number;
    balance: number;
  }[];
};

// ── Helpers ──

function formatSafePercent(value: number, total: number): string {
  if (total === 0) return "—";
  return formatPercent(safeDivide(value, total, 0)!, 1);
}

// ── Component ──

export function ExpensesContent() {
  const now = useToday();
  const currentYear = now.getFullYear();

  const [periodType, setPeriodType] = useState<ComparisonPeriod>("month");
  const [activeContributionProfileId] = useActiveContributionProfile();
  const [activeColumn] = useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  // ── Data queries ──

  const { data: apiCategories } = trpc.budget.listApiCategories.useQuery();
  const { data: apiActuals } = trpc.budget.listApiActuals.useQuery();
  const { data: budgetProfilesList } = useBudgetProfilesList();
  const { data: contributionProfilesList } =
    trpc.contributionProfile.list.useQuery();

  // Independent Salary Profile axis (the active profile).
  const { queryInput: salaryProfileInput } = useEffectiveSalaryProfileId();

  // The active profile for both budget and contribution: this page has no
  // picker, so localSelection is always null (see useEffectiveProfileId).
  const activeBudgetProfileId =
    budgetProfilesList?.find((p) => p.isActive)?.id ?? null;
  const { profileId: effectiveBudgetProfileId } = useEffectiveProfileId(
    "budget",
    {
      validIds: budgetProfilesList?.map((p) => p.id),
      localSelection: null,
      activeProfileId: activeBudgetProfileId,
    },
  );
  const { profileId: effectiveContributionProfileId } = useEffectiveProfileId(
    "contribution",
    {
      validIds: contributionProfilesList?.map((p) => p.id),
      localSelection: null,
      activeProfileId: activeContributionProfileId,
    },
  );

  const [storedActiveSalaryProfileId] = useActiveSalaryProfile();
  const { data: budgetData } = trpc.budget.computeActiveSummary.useQuery({
    selectedColumn: activeColumn,
    ...(effectiveBudgetProfileId != null
      ? { profileId: effectiveBudgetProfileId }
      : {}),
    selection: {
      contribution: activeContributionProfileId,
      salary: storedActiveSalaryProfileId,
    },
  });

  const paycheckInput = {
    ...(effectiveContributionProfileId != null
      ? { contributionProfileId: effectiveContributionProfileId }
      : {}),
    ...salaryProfileInput,
  };
  const { data: paycheckData } = trpc.paycheck.computeSummary.useQuery(
    Object.keys(paycheckInput).length > 0 ? paycheckInput : undefined,
  );

  const { data: yoyData, isLoading: yoyLoading } =
    trpc.projection.readings.getExpensesComparison.useQuery({
      period: periodType,
    });

  // The four cards read this month; the period buttons move only the Year-over-Year table.
  const { income, extra } = takeHomeInMonth(
    paycheckData?.people ?? [],
    currentMonthKey(now),
  );
  const monthlyNetIncome = income ?? 0;
  const noIncomeNote = paycheckData ? "no paycheck" : "";

  // Build budget-vs-actual by matching API categories to budget items
  const budgetVsActual = useMemo(() => {
    const groups = (apiCategories?.groups ?? []) as ApiCategoryGroup[];
    // budgetData.result is null only on the router's "no active profile"
    // branch, the one without rawItems, so narrowing on it needs no cast.
    const items = budgetData?.result ? budgetData.rawItems : [];
    const itemMap = new Map(
      items.filter((i) => i.apiCategoryId).map((i) => [i.apiCategoryId!, i]),
    );

    const rows: {
      group: string;
      category: string;
      budgeted: number;
      actual: number;
      diff: number;
      isEssential: boolean;
    }[] = [];

    for (const g of groups) {
      if (YNAB_EXPENSE_EXCLUDED_GROUPS.has(g.name)) continue;
      for (const c of g.categories) {
        // YNAB: negative activity = outflow (spending), positive = inflow (savings allocation).
        // Only count outflows as actual spending.
        const actual = c.activity < 0 ? Math.abs(c.activity) : 0;
        const linkedItem = itemMap.get(c.id);
        // Use API budgeted (same source as activity) for apples-to-apples comparison
        const budgetedMonthly = c.budgeted > 0 ? c.budgeted : 0;
        if (actual === 0 && budgetedMonthly === 0) continue;
        rows.push({
          group: g.name,
          category: c.name,
          budgeted: budgetedMonthly,
          actual,
          diff: actual - budgetedMonthly,
          isEssential: linkedItem?.isEssential ?? true,
        });
      }
    }

    return rows;
  }, [apiCategories, budgetData]);

  // Group-level summary for chart
  const groupSummary = useMemo(() => {
    const map = new Map<
      string,
      { budgeted: number; actual: number; isEssential: boolean }
    >();
    for (const r of budgetVsActual) {
      const existing = map.get(r.group) ?? {
        budgeted: 0,
        actual: 0,
        isEssential: true,
      };
      existing.budgeted += r.budgeted;
      existing.actual += r.actual;
      if (!r.isEssential) existing.isEssential = false;
      map.set(r.group, existing);
    }
    return Array.from(map.entries())
      .map(([name, data]) => ({
        name,
        budgeted: Math.round(data.budgeted),
        actual: Math.round(data.actual),
        diff: Math.round(data.actual - data.budgeted),
        isEssential: data.isEssential,
      }))
      .filter((g) => g.actual > 0 || g.budgeted > 0)
      .sort((a, b) => b.actual - a.actual);
  }, [budgetVsActual]);

  // Spending by category for pie chart
  const spendingPie = useMemo(() => {
    return groupSummary
      .filter((g) => g.actual > 0)
      .map((g, i) => ({
        name: g.name,
        value: g.actual,
        color: EXPENSE_PIE_COLORS[i % EXPENSE_PIE_COLORS.length],
      }));
  }, [groupSummary]);

  // Essential vs discretionary totals
  const { essentialTotal, discretionaryTotal, totalActual, totalBudgeted } =
    useMemo(() => {
      let essential = 0;
      let discretionary = 0;
      let budgeted = 0;
      for (const r of budgetVsActual) {
        if (r.isEssential) essential += r.actual;
        else discretionary += r.actual;
        budgeted += r.budgeted;
      }
      return {
        essentialTotal: essential,
        discretionaryTotal: discretionary,
        totalActual: essential + discretionary,
        totalBudgeted: budgeted,
      };
    }, [budgetVsActual]);

  const leftOver = monthlyNetIncome - totalActual;
  const leftOverShare = monthlyNetIncome > 0 ? leftOver / monthlyNetIncome : 0;

  const toggleGroup = useCallback((name: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  // ── No API fallback ──

  if (!apiActuals?.service && !yoyData?.service) {
    return (
      <div>
        <PageHeader title="Expenses" />
        <p className="text-muted mt-4 text-sm">
          Connect and sync a budget API to view expense data.
        </p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Expenses" />

      <StoredDataNotes notes={paycheckData?.unknownTypeNotes ?? []} />
      <CardBoundary title="Expense Summary">
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <SummaryCard
            label="Monthly Net Income"
            value={income === null ? "—" : formatCurrency(income)}
            sub={
              extra > 0
                ? `includes ${formatCurrency(extra)} extra paycheck`
                : "from paycheck"
            }
            color="text-primary"
          />
          <SummaryCard
            label="Total Budgeted"
            value={formatCurrency(totalBudgeted)}
            sub="this month"
            color="text-primary"
          />
          <SummaryCard
            label="Actual Spending"
            value={formatCurrency(totalActual)}
            sub={totalActual > totalBudgeted ? "over budget" : "under budget"}
            color={overUnderTextColor(totalActual - totalBudgeted)}
          />
          <SummaryCard
            label="Left Over After Spending"
            value={monthlyNetIncome > 0 ? formatPercent(leftOverShare, 1) : "—"}
            sub={
              income === null
                ? noIncomeNote
                : `${formatCurrency(Math.max(0, income - totalActual))} left over`
            }
            color={
              leftOverShare >= 0.2
                ? STATUS_COLORS.green.text
                : leftOverShare >= 0.1
                  ? STATUS_COLORS.amber.text
                  : STATUS_COLORS.red.text
            }
          />
        </div>
      </CardBoundary>

      <CardBoundary title="Budget vs Actual Charts">
        {groupSummary.length > 0 && (
          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card
              title="Budget vs Actual — This Month"
              titleAs="h2"
              className="lg:col-span-2"
            >
              <BudgetVsActualBar data={groupSummary} />
            </Card>
            <Card title="Spending Breakdown" titleAs="h2">
              {spendingPie.length > 0 ? (
                <SpendingPie data={spendingPie} />
              ) : (
                <p className="text-faint py-8 text-center text-xs">
                  No spending data
                </p>
              )}

              {/* Essential vs Discretionary mini-bar */}
              {totalActual > 0 && (
                <div className="mt-3 space-y-1">
                  <div className="text-caption text-muted flex justify-between">
                    <span>
                      Essential {formatSafePercent(essentialTotal, totalActual)}
                    </span>
                    <span>
                      Discretionary{" "}
                      {formatSafePercent(discretionaryTotal, totalActual)}
                    </span>
                  </div>
                  <div className="bg-surface-elevated flex h-2 overflow-hidden rounded-full">
                    <div
                      className={`${essentialColor()} transition-all`}
                      style={{
                        width: `${(essentialTotal / totalActual) * 100}%`,
                      }}
                    />
                    <div
                      className={`${discretionaryColor()} transition-all`}
                      style={{
                        width: `${(discretionaryTotal / totalActual) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}
      </CardBoundary>

      <CardBoundary title="Category Detail">
        {budgetVsActual.length > 0 && (
          <Card
            title="Category Detail — This Month"
            titleAs="h2"
            className="mb-6"
          >
            <TableFrame>
              <thead>
                <tr>
                  <th
                    className={`${TABLE_HEAD_CELL} ${FIXED_COLUMN} text-left`}
                  >
                    Category
                  </th>
                  <th className={`${TABLE_HEAD_CELL} text-right`}>Budgeted</th>
                  <th className={`${TABLE_HEAD_CELL} text-right`}>Actual</th>
                  <th className={`${TABLE_HEAD_CELL} text-right`}>Diff</th>
                  <th className={`${TABLE_HEAD_CELL} w-32 text-right`}>
                    % Used
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupSummary.map((group) => {
                  const isExpanded = expandedGroups.has(group.name);
                  const groupItems = budgetVsActual.filter(
                    (r) => r.group === group.name,
                  );
                  const percentUsed =
                    group.budgeted > 0
                      ? group.actual / group.budgeted
                      : group.actual > 0
                        ? 999
                        : 0;
                  return (
                    <GroupRows
                      key={group.name}
                      group={group}
                      items={groupItems}
                      isExpanded={isExpanded}
                      onToggle={() => toggleGroup(group.name)}
                      percentUsed={percentUsed}
                    />
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-strong border-t-2 font-semibold">
                  <td className={`text-primary px-3 py-2 ${FIXED_COLUMN}`}>
                    Total
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatCurrency(totalBudgeted)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatCurrency(totalActual)}
                  </td>
                  <td
                    className={`px-3 py-2 text-right tabular-nums ${overUnderTextColor(totalActual - totalBudgeted)}`}
                  >
                    {formatCurrency(Math.abs(totalActual - totalBudgeted))}
                    {totalActual > totalBudgeted ? " over" : " under"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <ProgressBar
                      value={safeDivide(totalActual, totalBudgeted, 0)}
                      variant="success"
                      ariaLabel="Of budget"
                      allowOver
                      inline
                    />
                  </td>
                </tr>
              </tfoot>
            </TableFrame>
          </Card>
        )}
      </CardBoundary>

      <CardBoundary title="Year-over-Year Comparison">
        <Card
          title="Year-over-Year Comparison"
          titleAs="h2"
          headerRight={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <SegmentedControl
                look="tray-md"
                ariaLabel="Comparison period"
                value={periodType}
                options={COMPARISON_PERIODS.map((p) => ({
                  value: p,
                  label: COMPARISON_PERIOD_BUTTON[p],
                }))}
                onChange={setPeriodType}
              />
              {yoyData && (
                <span className="text-muted text-xs">
                  {comparisonPeriodLabel(yoyData.periods)} vs{" "}
                  {yoyData.periods.priorYear}
                </span>
              )}
            </div>
          }
        >
          {yoyLoading ? (
            <SkeletonChart height={128} />
          ) : yoyData?.total && yoyData.categories.length > 0 ? (
            <div data-reading="expensesComparison">
              <TableFrame>
                <thead>
                  <tr>
                    <th
                      className={`${TABLE_HEAD_CELL} ${FIXED_COLUMN} text-left`}
                    >
                      Category
                    </th>
                    <th className={`${TABLE_HEAD_CELL} text-right`}>
                      {yoyData.periods.year}
                    </th>
                    <th className={`${TABLE_HEAD_CELL} text-right`}>
                      {yoyData.periods.priorYear}
                    </th>
                    <th className={`${TABLE_HEAD_CELL} text-right`}>Diff</th>
                    <th className={`${TABLE_HEAD_CELL} text-right`}>
                      % Change
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {yoyData.categories.map((cat) => (
                    <tr key={cat.id} className={TABLE_ROW}>
                      <td
                        className={`text-secondary px-3 py-1.5 ${FIXED_COLUMN}`}
                      >
                        <span className={TABLE_FIXED_NAME}>{cat.name}</span>
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {formatCurrency(cat.spent)}
                      </td>
                      <td className="text-muted px-3 py-1.5 text-right tabular-nums">
                        {formatCurrency(cat.spentBefore)}
                      </td>
                      <td
                        className={`px-3 py-1.5 text-right tabular-nums ${overUnderTextColor(cat.spentMore)}`}
                      >
                        {cat.spentMore === 0
                          ? "—"
                          : `${formatCurrency(Math.abs(cat.spentMore))} ${cat.spentMore > 0 ? "more" : "less"}`}
                      </td>
                      <td
                        className={`px-3 py-1.5 text-right tabular-nums ${overUnderTextColor(cat.spentMorePercent ?? 0)}`}
                      >
                        {cat.spentMorePercent !== null
                          ? `${cat.spentMorePercent > 0 ? "+" : ""}${formatPercent(cat.spentMorePercent / 100, 1)}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-strong border-t-2 font-semibold">
                    <td className={`px-3 py-2 ${FIXED_COLUMN}`}>Total</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatCurrency(yoyData.total.spent)}
                    </td>
                    <td className="text-muted px-3 py-2 text-right tabular-nums">
                      {formatCurrency(yoyData.total.spentBefore)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </TableFrame>
            </div>
          ) : (
            <p className="text-faint py-4 text-center text-xs">
              No comparison data available for this period.
            </p>
          )}
        </Card>
      </CardBoundary>
      <MerchantSearch thisYear={currentYear} />
    </div>
  );
}

// ── Sub-components ──

/** A table's first column on a phone: it stays put on the card's surface. */
const FIXED_COLUMN = `max-md:z-10 max-md:bg-surface-primary ${TABLE_FIXED_CELL}`;

function SummaryCard({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: string;
  sub: string;
  color: string;
}) {
  return (
    <div className={FIGURE_TILE_BOX}>
      <FigureTile name={label} tip={null} note={sub}>
        <span className={color}>{value}</span>
      </FigureTile>
    </div>
  );
}

function GroupRows({
  group,
  items,
  isExpanded,
  onToggle,
  percentUsed,
}: {
  group: {
    name: string;
    budgeted: number;
    actual: number;
    diff: number;
    isEssential: boolean;
  };
  items: {
    category: string;
    budgeted: number;
    actual: number;
    diff: number;
    isEssential: boolean;
  }[];
  isExpanded: boolean;
  onToggle: () => void;
  percentUsed: number;
}) {
  return (
    <>
      <tr
        className="bg-surface-sunken hover:bg-surface-elevated cursor-pointer border-b"
        onClick={onToggle}
      >
        <td
          className={`text-primary bg-surface-sunken px-3 py-1.5 font-semibold max-md:z-10 ${TABLE_FIXED_CELL}`}
        >
          <span className="flex items-center gap-1.5">
            <ExpandRowButton expanded={isExpanded} label={group.name} />
            <span
              className={`h-2 w-2 flex-shrink-0 rounded-full ${group.isEssential ? essentialColor() : discretionaryColor()}`}
            />
            <span className={TABLE_FIXED_NAME}>{group.name}</span>
            <span className="text-caption text-faint font-normal">
              ({items.length})
            </span>
          </span>
        </td>
        <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
          {formatCurrency(group.budgeted)}
        </td>
        <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
          {formatCurrency(group.actual)}
        </td>
        <td
          className={`px-3 py-1.5 text-right font-semibold tabular-nums ${overUnderTextColor(group.diff)}`}
        >
          {formatCurrency(Math.abs(group.diff))}
          {group.diff > 0 ? " over" : " under"}
        </td>
        <td className="px-3 py-1.5 text-right">
          <ProgressBar
            value={percentUsed}
            variant="success"
            ariaLabel="Of budget"
            allowOver
            inline
          />
        </td>
      </tr>
      {isExpanded &&
        items
          .sort((a, b) => b.actual - a.actual)
          .map((item) => {
            const itemPercent =
              item.budgeted > 0
                ? item.actual / item.budgeted
                : item.actual > 0
                  ? 999
                  : 0;
            return (
              <tr key={item.category} className={TABLE_ROW}>
                <td className={`text-muted py-1 pr-3 pl-8 ${FIXED_COLUMN}`}>
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${item.isEssential ? essentialColor() : discretionaryColor()}`}
                    />
                    <span className={TABLE_FIXED_NAME}>{item.category}</span>
                  </span>
                </td>
                <td className="text-muted px-3 py-1 text-right tabular-nums">
                  {item.budgeted > 0 ? formatCurrency(item.budgeted) : "—"}
                </td>
                <td className="text-secondary px-3 py-1 text-right tabular-nums">
                  {formatCurrency(item.actual)}
                </td>
                <td
                  className={`px-3 py-1 text-right text-xs tabular-nums ${overUnderTextColor(item.diff)}`}
                >
                  {item.budgeted > 0 ? (
                    <>
                      {formatCurrency(Math.abs(item.diff))}
                      {item.diff > 0 ? " over" : " under"}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-3 py-1 text-right">
                  {item.budgeted > 0 ? (
                    <ProgressBar
                      value={itemPercent}
                      variant="success"
                      ariaLabel="Of budget"
                      allowOver
                      inline
                      small
                    />
                  ) : null}
                </td>
              </tr>
            );
          })}
    </>
  );
}
