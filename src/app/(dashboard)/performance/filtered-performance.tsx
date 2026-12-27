"use client";

/** The Performance page's custom filter: the accounts and years you pick, summed by year. */

import type { RouterOutputs } from "@/lib/trpc";
import { useViewChoice } from "@/lib/hooks/use-view-choice";
import { accountTypeToPerformanceCategory } from "@/lib/config/display-labels";
import { isRetirementMoney } from "@/lib/config/account-types";
import { AccountPicker } from "@/components/performance/account-picker";
import { TabGroup } from "@/components/performance/category-tabs";
import { FilteredAccountTable } from "@/components/performance/filtered-account-table";
import { FilteredSummary } from "@/components/performance/filtered-summary";
import {
  YearRangePicker,
  type YearRange,
} from "@/components/performance/year-range-picker";
import type {
  AccountRow,
  AnnualRow,
  MasterAccount,
} from "@/components/performance/types";
import {
  linkableRollupReturn,
  rollupFlows,
} from "@/lib/pure/investments/return-capital";
import { addShifts, returnTiming } from "@/lib/pure/investments/return-timing";
import {
  aggregateAccountsByYear,
  chainReturns,
  type AccountRowLike,
} from "@/lib/pure/investments/returns";
import { selectedAccountIdsFrom } from "@/lib/pure/investments/selected-account-ids";

type Summary = Pick<
  RouterOutputs["performance"]["computeSummary"],
  "accountRows" | "accountTypeCategories" | "currentYear" | "parentCategories"
>;

/** The saved accounts and years, as strings: a view choice can't hold Sets. The page
 *  calls it, so a save still under way outlasts the filter being closed. */
export function usePerformanceFilter() {
  const [selectedAccountIdsStr, setSelectedAccountIdsStr] =
    useViewChoice<string>("performance_selected_account_ids", "");
  const [yearRangeStr, setYearRangeStr] = useViewChoice<string>(
    "performance_year_range",
    "",
  );
  return {
    selectedAccountIdsStr,
    setSelectedAccountIdsStr,
    yearRangeStr,
    setYearRangeStr,
  };
}

const setsEqual = (a: Set<number>, b: Set<number>) =>
  a.size === b.size && [...a].every((x) => b.has(x));

const accountRowLike = (r: Summary["accountRows"][number]): AccountRowLike => ({
  performanceAccountId: r.performanceAccountId,
  year: r.year,
  beginningBalance: String(r.beginningBalance),
  totalContributions: String(r.totalContributions),
  yearlyGainLoss: String(r.yearlyGainLoss),
  endingBalance: String(r.endingBalance),
  employerContributions: String(r.employerContributions),
  distributions: String(r.distributions),
  fees: String(r.fees),
  rollovers: String(r.rollovers),
});

/** The category whose accounts that year are the ones selected, if any. Portfolio is every
 *  account; Retirement is those whose own stored parent category is Retirement. */
function matchedCategoryForYear(
  { accountRows, accountTypeCategories, parentCategories }: Summary,
  selectedAccountIds: Set<number>,
  year: number,
): string | null {
  const yearAccounts = (accountRows as AccountRow[]).filter(
    (r) => r.year === year,
  );
  const selectionThisYear = new Set(
    [...selectedAccountIds].filter((id) =>
      yearAccounts.some((r) => r.performanceAccountId === id),
    ),
  );
  if (selectionThisYear.size === 0) return null;
  const isSelection = (rows: AccountRow[]) => {
    const ids = new Set(
      rows
        .map((r) => r.performanceAccountId)
        .filter((id): id is number => id != null),
    );
    return ids.size > 0 && setsEqual(ids, selectionThisYear);
  };

  for (const cat of accountTypeCategories)
    if (
      isSelection(
        yearAccounts.filter(
          (r) => accountTypeToPerformanceCategory(r.accountType) === cat,
        ),
      )
    )
      return cat;
  if (
    parentCategories.includes("Retirement") &&
    isSelection(yearAccounts.filter((r) => isRetirementMoney(r.parentCategory)))
  )
    return "Retirement";
  if (parentCategories.includes("Portfolio") && isSelection(yearAccounts))
    return "Portfolio";
  return null;
}

/** A summed year's timing line, from its accounts' dated money. */
function summedTiming(
  row: ReturnType<typeof aggregateAccountsByYear>[number],
  accounts: Summary["accountRows"],
) {
  const dated = accounts.map((r) => r.dated);
  return returnTiming(
    {
      ...rollupFlows(row),
      yearlyGainLoss: row.gainLoss,
      annualReturnPct: row.returnPct,
    },
    addShifts(dated.map((d) => d.shift)),
    // Every row of a year covers the same days.
    dated[0]?.period ?? null,
  );
}

/** A whole-category selection uses the stored annual row, which finalizing can set apart from
 *  its accounts' sum; anything else sums live. */
function filteredYearRowsOf(
  data: Summary,
  annualRows: AnnualRow[],
  selectedAccountIds: Set<number>,
  yearRange: YearRange,
) {
  return aggregateAccountsByYear(
    data.accountRows.map(accountRowLike),
    selectedAccountIds,
    yearRange,
  ).map((row) => {
    const matchedCategory = matchedCategoryForYear(
      data,
      selectedAccountIds,
      row.year,
    );
    const stored = annualRows.find(
      (r) =>
        r.year === row.year && r.category === matchedCategory && r.isFinalized,
    );
    if (!stored) {
      const accounts = data.accountRows.filter(
        (r) =>
          r.year === row.year &&
          r.performanceAccountId !== null &&
          selectedAccountIds.has(r.performanceAccountId),
      );
      return { ...row, accounts, timing: summedTiming(row, accounts) };
    }
    return {
      year: row.year,
      beginBal: stored.beginningBalance,
      contribs: stored.totalContributions,
      gainLoss: stored.yearlyGainLoss,
      endBal: stored.endingBalance,
      employer: stored.employerContributions,
      distributions: stored.distributions,
      fees: stored.fees,
      rollovers: stored.rollovers,
      returnPct: stored.annualReturnPct,
      timing: stored.timing,
    };
  });
}

type FilteredPerformanceProps = {
  data: Summary;
  annualRows: AnnualRow[];
  masterAccounts: MasterAccount[];
  filter: ReturnType<typeof usePerformanceFilter>;
  nowYear: number;
  onBack: () => void;
};

export function FilteredPerformance({
  data,
  annualRows,
  masterAccounts,
  filter,
  nowYear,
  onBack,
}: FilteredPerformanceProps) {
  const { accountRows, accountTypeCategories, parentCategories } = data;
  const currentYear = data.currentYear ?? nowYear;
  // The default selection includes inactive accounts: the category rollups count their
  // past balances. "Show inactive" only affects the picker list.
  const allAccountIds = new Set(masterAccounts.map((m) => m.id));
  const selectedAccountIds = selectedAccountIdsFrom(
    filter.selectedAccountIdsStr,
    allAccountIds,
  );
  const setSelectedAccountIds = (ids: Set<number>) =>
    filter.setSelectedAccountIdsStr(
      setsEqual(ids, allAccountIds)
        ? ""
        : ids.size === 0
          ? "none"
          : [...ids].sort((a, b) => a - b).join(","),
    );

  const accountYears = accountRows.map((r) => r.year);
  const minYear = accountYears.length ? Math.min(...accountYears) : currentYear;
  const maxYear = accountYears.length ? Math.max(...accountYears) : currentYear;
  const { yearRangeStr } = filter;
  const yearRange: YearRange | null =
    typeof yearRangeStr === "string" && yearRangeStr
      ? (() => {
          const [start, end] = yearRangeStr.split("-").map(Number);
          return { start: start ?? minYear, end: end ?? maxYear };
        })()
      : null;
  const effectiveYearRange = yearRange ?? { start: minYear, end: maxYear };

  const filteredYearRows = filteredYearRowsOf(
    data,
    annualRows,
    selectedAccountIds,
    effectiveYearRange,
  );

  // CategoryTabs' TabGroup, as the category page's "By Account" / "Rollup" split.
  const quickSelect = (
    label: string,
    includes: (account: MasterAccount) => boolean,
  ) => ({
    label,
    ids: new Set(masterAccounts.filter(includes).map((m) => m.id)),
  });
  const accountTypeQuickSelects = accountTypeCategories.map((cat) =>
    quickSelect(
      cat,
      (m) => accountTypeToPerformanceCategory(m.accountType) === cat,
    ),
  );
  const rollupQuickSelects = [
    quickSelect("Retirement", (m) => isRetirementMoney(m.parentCategory)),
    quickSelect("Portfolio", () => true),
  ].filter((o) =>
    (parentCategories as readonly string[] | undefined)?.includes(o.label),
  );
  const allQuickSelects = [...accountTypeQuickSelects, ...rollupQuickSelects];
  const activeQuickSelect =
    allQuickSelects.find((o) => setsEqual(o.ids, selectedAccountIds))?.label ??
    "";
  const onQuickSelectChange = (label: string) => {
    const match = allQuickSelects.find((o) => o.label === label);
    if (match) setSelectedAccountIds(new Set(match.ids));
  };

  return (
    <div className="mb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-muted text-xs font-medium tracking-wide uppercase">
              Accounts
            </span>
            <AccountPicker
              masterAccounts={masterAccounts}
              selectedAccountIds={selectedAccountIds}
              onChange={setSelectedAccountIds}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted text-xs font-medium tracking-wide uppercase">
              Years
            </span>
            <YearRangePicker
              minYear={minYear}
              maxYear={maxYear}
              currentYear={currentYear}
              value={yearRange}
              onChange={(range) =>
                filter.setYearRangeStr(
                  range ? `${range.start}-${range.end}` : "",
                )
              }
            />
          </div>
          <TabGroup
            label="By Account"
            helpText="Select every account of a given type"
            categories={accountTypeQuickSelects.map((o) => o.label)}
            activeCategory={activeQuickSelect}
            onCategoryChange={onQuickSelectChange}
          />
          <TabGroup
            label="Rollup"
            helpText="Select the full account set behind a rollup"
            categories={rollupQuickSelects.map((o) => o.label)}
            activeCategory={activeQuickSelect}
            onCategoryChange={onQuickSelectChange}
          />
        </div>
        <button
          onClick={onBack}
          className="text-label border-surface-strong bg-surface-elevated text-faint hover:text-primary hover:bg-surface-strong rounded border px-2.5 py-1 whitespace-nowrap transition-colors"
          title="Switch back to the preset category/rollup view (Since Inception, all accounts by type)"
        >
          ← Back to Category View
        </button>
      </div>

      {effectiveYearRange.end > effectiveYearRange.start && (
        <FilteredSummary
          chained={chainReturns(filteredYearRows.map(linkableRollupReturn))}
          totalYears={effectiveYearRange.end - effectiveYearRange.start + 1}
          endingBalance={filteredYearRows.at(-1)?.endBal ?? 0}
          totalGainLoss={filteredYearRows.reduce((s, r) => s + r.gainLoss, 0)}
        />
      )}

      <FilteredAccountTable rows={filteredYearRows} />
    </div>
  );
}
