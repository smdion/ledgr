"use client";

/** Year-by-year projection table with dynamic column headers, accumulation/decumulation row delegation, and Monte Carlo overlay. */
import { useHighIncomeHousehold } from "@/lib/hooks/use-high-income-household";
import { ProjectionTableSkeleton } from "./projection-table-skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { useFocusMatch } from "@/lib/hooks/use-focus";
import { HelpTip } from "@/components/ui/help-tip";
import { useSavingsRateOptions } from "@/lib/hooks/use-savings-rate-options";
import { ScrollEdges } from "@/components/ui/scroll-edges";
import { TABLE_FIXED_CARD } from "@/components/ui/table-frame";
import { Toggle } from "@/components/ui/toggle";
import { PillBtn, LabeledPillGroup } from "@/components/ui/pill-btn";
import { accountTextColor, taxTypeTextColor } from "@/lib/utils/colors";
import {
  getAccountSegments,
  getAllCategories,
  getColumnLabel,
  parseColumnKey,
} from "@/lib/config/account-types";
import {
  TAX_BUCKET_DESCRIPTIONS,
  taxTypeLabel,
} from "@/lib/config/display-labels";
import {
  PROJECTION_COLUMN_TIPS,
  SPENDING_COLUMNS,
} from "@/lib/config/display-labels/projection-table-help";
import { catDisplayLabel } from "../projection-display";
import { isAccumYear } from "@/lib/pure/retirement/parent-category-filter";
import { NO_ACCOUNTS_NOTE } from "../no-rows-note";
import { _singleBucketCategories } from "./bucket-slots";
import type { ProjectionTableProps } from "../projection-table-types";
import { type RenderSimulationCellOptions } from "./projection-table-mc-cell";
import { AccumulationRow } from "./projection-table-accum-row";
import { DecumulationRow } from "./projection-table-decum-row";
import { ContributionMethodologySection } from "./projection-table-contrib-methodology";
import { TaxSummaryCard } from "./tax-summary-card";
import { FirstYearBudgetLine, SpendingHeaders } from "./spending-cells";

/**
 * Unified projection table — accumulation + decumulation year-by-year data.
 * Row rendering delegated to AccumulationRow and DecumulationRow components.
 */
export function ProjectionTable({
  state,
  people,
  parentCategoryFilter,
  accumulationBudgetProfileId,
  accumulationBudgetColumn,
  accumulationExpenseOverride,
}: ProjectionTableProps) {
  const focusedYear = useFocusMatch("projectionYear")?.year ?? null;
  const {
    accumOverrides,
    decumOverrides,
    balanceView,
    setBalanceView,
    contributionView,
    setContributionView,
    showAllYears,
    setShowAllYears,
    diagMode,
    isPersonFiltered,
    personFilterName,
    dbSalaryOverrides,
    dbBudgetOverrides,
    simulationBandsByYear,
    simulationDetByYear,
    getFilteredYears,
    visibleColumns,
    columnLabel,
    contributionHeaderTooltip,
    balanceHeaderTooltip,
    result,
    deflate,
    dollarMode,
    renderTooltip,
    hasIndividualAccountData,
  } = state;

  // The Rate column counts the match as the shared savings-rate switch says.
  const { highIncome, queries: highIncomeQueries } = useHighIncomeHousehold();
  const { excludeMatch } = useSavingsRateOptions(highIncome === true);

  // Shared MC cell rendering options — passed to row components
  const simulationCellOpts: RenderSimulationCellOptions = {
    simulationBandsByYear,
    simulationDetByYear,
    deflate,
    isPersonFiltered,
    parentCategoryFilter,
    diagMode,
    renderTooltip,
  };
  const skeleton = <ProjectionTableSkeleton />;
  if (queryPending(highIncomeQueries) || highIncome === undefined)
    return <QueryBoundary query={highIncomeQueries} fallback={skeleton} />;

  return (
    <>
      {result && isPersonFiltered && (
        <div className="text-caption text-faint mb-1">
          Showing {personFilterName}&apos;s accounts only.
        </div>
      )}
      {result && !hasIndividualAccountData && (
        <div className="text-caption text-faint mb-1">{NO_ACCOUNTS_NOTE}</div>
      )}
      {result && (
        <>
          <FirstYearBudgetLine
            years={result.projectionByYear}
            deflate={deflate}
            dollarMode={dollarMode}
          />
          <div className="mb-2 flex flex-wrap items-center gap-2 print:hidden">
            <LabeledPillGroup label="Contributions">
              <PillBtn
                active={contributionView === "account"}
                onClick={() => setContributionView("account")}
                label="Account"
              />
              <PillBtn
                active={contributionView === "taxType"}
                onClick={() => setContributionView("taxType")}
                label="Tax Type"
              />
            </LabeledPillGroup>
            {hasIndividualAccountData && (
              <LabeledPillGroup label="Balances">
                <PillBtn
                  active={balanceView === "taxType"}
                  onClick={() => setBalanceView("taxType")}
                  label="Tax Type"
                />
                <PillBtn
                  active={balanceView === "account"}
                  onClick={() => setBalanceView("account")}
                  label="Account"
                />
              </LabeledPillGroup>
            )}
            <Toggle
              label="All years"
              isChecked={showAllYears}
              onChange={setShowAllYears}
              size="xs"
            />
          </div>
          <ScrollEdges
            surface="page"
            className="projection-table-scroll max-h-[28rem] overflow-y-auto print:max-h-none print:overflow-visible"
          >
            <table
              className="projection-table text-xs print:text-[7px]"
              aria-label="Year-by-year retirement projection table with contributions, balances by tax bucket, and withdrawals"
              style={{
                minWidth:
                  (balanceView === "account" || contributionView === "account"
                    ? 1580
                    : 1280) + (simulationBandsByYear ? 120 : 0),
              }}
            >
              <caption className="sr-only">
                {PROJECTION_COLUMN_TIPS.caption}
              </caption>
              <thead className="bg-surface-primary sticky top-0 z-10">
                {/* Column group headers */}
                <tr className="border-subtle border-b">
                  <th
                    colSpan={2}
                    className="text-caption text-faint py-1 text-center font-semibold tracking-wider uppercase"
                  >
                    Timeline
                  </th>
                  <th
                    colSpan={
                      3 +
                      (contributionView === "account"
                        ? getAllCategories().filter((c) =>
                            visibleColumns.contributionCats.has(c),
                          ).length
                        : (
                            ["preTax", "taxFree", "hsa", "afterTax"] as const
                          ).filter((t) =>
                            visibleColumns.contributionTaxTypes.has(t),
                          ).length)
                    }
                    className="text-caption text-faint border-subtle border-l py-1 text-center font-semibold tracking-wider uppercase"
                  >
                    Contributions{" "}
                    {contributionView === "taxType" ? "(by Tax Type)" : ""}
                  </th>
                  <th
                    colSpan={2}
                    className="text-caption text-faint border-subtle border-l py-1 text-center font-semibold tracking-wider uppercase"
                  >
                    {SPENDING_COLUMNS.group}
                  </th>
                  <th
                    colSpan={
                      1 +
                      (balanceView === "taxType"
                        ? (
                            ["preTax", "taxFree", "hsa", "afterTax"] as const
                          ).filter((t) => visibleColumns.balanceTaxTypes.has(t))
                            .length
                        : getAccountSegments()
                            .map((s) => s.key)
                            .filter((a) =>
                              visibleColumns.balanceAccounts.has(a),
                            ).length)
                    }
                    className="text-caption text-faint border-subtle border-l py-1 text-center font-semibold tracking-wider uppercase"
                  >
                    Balances{" "}
                    {hasIndividualAccountData
                      ? balanceView === "account"
                        ? "(by Account)"
                        : "(by Tax Type)"
                      : ""}
                  </th>
                  {simulationBandsByYear && (
                    <th className="text-caption text-faint border-subtle border-l py-1 text-center font-semibold tracking-wider uppercase">
                      Simulation
                    </th>
                  )}
                  <th className="text-caption text-faint border-subtle border-l py-1 text-center font-semibold tracking-wider uppercase">
                    Notes
                  </th>
                </tr>
                <tr className="border-b whitespace-nowrap print:whitespace-normal">
                  <th
                    className={`text-muted py-1.5 pr-2 text-left font-medium ${TABLE_FIXED_CARD}`}
                  >
                    Year
                    <HelpTip text="Calendar year of the projection. Hover a year to see each person's age." />
                  </th>
                  <th className="text-muted px-2 py-1.5 text-left font-medium">
                    Phase
                    <HelpTip text={PROJECTION_COLUMN_TIPS.phase} />
                  </th>
                  <th className="text-muted border-subtle border-l px-2 py-1.5 text-right font-medium">
                    Salary
                    <HelpTip text="Gross annual salary before deductions, growing by each person's Pre-Retirement Raise, or with inflation when none is typed" />
                  </th>
                  <th className="text-faint px-2 py-1.5 text-right font-medium">
                    Rate
                    <HelpTip
                      text={PROJECTION_COLUMN_TIPS.rate(!excludeMatch)}
                    />
                  </th>
                  {contributionView === "account"
                    ? getAllCategories()
                        .filter((c) => visibleColumns.contributionCats.has(c))
                        .map((cat) => (
                          <th
                            key={cat}
                            className={`px-2 py-1.5 text-right ${accountTextColor(cat)} font-medium`}
                          >
                            {catDisplayLabel[cat] ?? cat}
                            <HelpTip
                              text={
                                contributionHeaderTooltip[cat] ??
                                `Contributions to ${catDisplayLabel[cat] ?? cat}`
                              }
                            />
                          </th>
                        ))
                    : (["preTax", "taxFree", "hsa", "afterTax"] as const)
                        .filter((t) =>
                          visibleColumns.contributionTaxTypes.has(t),
                        )
                        .map((bucket) => (
                          <th
                            key={bucket}
                            className={`px-2 py-1.5 text-right ${taxTypeTextColor(bucket)} font-medium`}
                          >
                            {taxTypeLabel(bucket)}
                            <HelpTip
                              text={TAX_BUCKET_DESCRIPTIONS[bucket] ?? bucket}
                            />
                          </th>
                        ))}
                  <th className="text-muted px-2 py-1.5 text-right font-medium">
                    In / Out
                    <HelpTip text="Saving years: contributions and employer match going in. Withdrawal years: the total withdrawn. A working year whose pay doesn't cover its spending shows both: what went in, and below it what came out. Hover for the money in and out." />
                  </th>
                  <SpendingHeaders />
                  {balanceView === "taxType" ? (
                    <>
                      {(["preTax", "taxFree", "hsa", "afterTax"] as const)
                        .filter((t) => visibleColumns.balanceTaxTypes.has(t))
                        .map((bucket, i) => (
                          <th
                            key={bucket}
                            className={`px-2 py-1.5 text-right ${taxTypeTextColor(bucket)} font-medium ${i === 0 ? "border-subtle border-l" : ""}`}
                          >
                            {taxTypeLabel(bucket)}
                            <HelpTip
                              text={
                                balanceHeaderTooltip.taxType[bucket] ??
                                `${taxTypeLabel(bucket)} balance`
                              }
                            />
                          </th>
                        ))}
                    </>
                  ) : (
                    <>
                      {getAccountSegments()
                        .map((s) => s.key)
                        .filter((a) => visibleColumns.balanceAccounts.has(a))
                        .map((accountKey, i) => {
                          const parsed = parseColumnKey(accountKey);
                          const catKey = parsed?.category ?? accountKey;
                          return (
                            <th
                              key={accountKey}
                              className={`px-2 py-1.5 text-right ${accountTextColor(catKey)} font-medium whitespace-nowrap ${i === 0 ? "border-subtle border-l" : ""}`}
                            >
                              {columnLabel[accountKey] ??
                                getColumnLabel(accountKey)}
                              <HelpTip
                                text={
                                  balanceHeaderTooltip.account[accountKey] ??
                                  columnLabel[accountKey] ??
                                  getColumnLabel(accountKey)
                                }
                              />
                            </th>
                          );
                        })}
                    </>
                  )}
                  <th className="text-muted px-2 py-1.5 text-right font-semibold">
                    Balance
                    <HelpTip text={PROJECTION_COLUMN_TIPS.balance} />
                  </th>
                  {simulationBandsByYear && (
                    <th className="text-muted border-subtle border-l px-2 py-1.5 text-right font-medium whitespace-nowrap">
                      Sim. Median
                      <HelpTip text="Simulation median (50th percentile) — half of simulated outcomes are above, half below. Hover for the spread of runs." />
                    </th>
                  )}
                  <th className="text-faint border-subtle border-l py-1.5 pl-2 text-left font-medium whitespace-nowrap">
                    Info
                    <HelpTip text={PROJECTION_COLUMN_TIPS.info} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {getFilteredYears(result.projectionByYear).map((yearRow) => {
                  const focused = yearRow.year === focusedYear;
                  const isPhaseTransition =
                    yearRow.phase === "decumulation" &&
                    result.projectionByYear.findIndex(
                      (y) => y.phase === "decumulation",
                    ) === result.projectionByYear.indexOf(yearRow);
                  const hasOverride =
                    accumOverrides.some((o) => o.year === yearRow.year) ||
                    decumOverrides.some((o) => o.year === yearRow.year);

                  const accumOverrideNotes = accumOverrides.find(
                    (o) => o.year === yearRow.year,
                  )?.notes;
                  const decumOverrideNotes = decumOverrides.find(
                    (o) => o.year === yearRow.year,
                  )?.notes;
                  const salaryOverrideNotes = dbSalaryOverrides?.find(
                    (o) => o.projectionYear === yearRow.year,
                  )?.notes;
                  const budgetOverrideNotes = dbBudgetOverrides?.find(
                    (o) => o.projectionYear === yearRow.year,
                  )?.notes;

                  if (isAccumYear(yearRow)) {
                    return (
                      <AccumulationRow
                        key={yearRow.year}
                        yr={yearRow}
                        focused={focused}
                        state={state}
                        parentCategoryFilter={parentCategoryFilter}
                        rateIncludesMatch={!excludeMatch}
                        isPhaseTransition={isPhaseTransition}
                        hasOverride={hasOverride}
                        accumOverrideNotes={accumOverrideNotes}
                        salaryOverrideNotes={salaryOverrideNotes}
                        budgetOverrideNotes={budgetOverrideNotes}
                        accumulationBudgetProfileId={
                          accumulationBudgetProfileId
                        }
                        accumulationBudgetColumn={accumulationBudgetColumn}
                        accumulationExpenseOverride={
                          accumulationExpenseOverride
                        }
                        people={people}
                        simulationCellOpts={simulationCellOpts}
                      />
                    );
                  }

                  return (
                    <DecumulationRow
                      key={yearRow.year}
                      yearRow={yearRow}
                      focused={focused}
                      state={state}
                      parentCategoryFilter={parentCategoryFilter}
                      isPhaseTransition={isPhaseTransition}
                      hasOverride={hasOverride}
                      decumOverrideNotes={decumOverrideNotes}
                      salaryOverrideNotes={salaryOverrideNotes}
                      budgetOverrideNotes={budgetOverrideNotes}
                      simulationCellOpts={simulationCellOpts}
                    />
                  );
                })}
              </tbody>
            </table>
          </ScrollEdges>
        </>
      )}

      {/* Lifetime tax summary — below the table, above the methodology
          blurb. Decumulation only, see the card's own docblock. */}
      {result && (
        <div className="mt-2 print:hidden">
          <TaxSummaryCard state={state} />
        </div>
      )}

      {/* Methodology links/validation-evidence are engine-internal
          detail, not report content — the print report's own "Behind the
          Scenes" section covers assumptions instead. */}
      <div className="print:hidden">
        <ContributionMethodologySection state={state} />
      </div>
    </>
  );
}
