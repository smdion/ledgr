/** Renders a single accumulation-phase table row with salary, contribution breakdowns, balance columns, and MC cell. */
import React, { useRef } from "react";
import { useScrollToFocus } from "@/components/ui/focus-target";
import { Tooltip } from "@/components/ui/tooltip";
import { BalanceCell } from "./balance-cell";
import { accountTextColor, taxTypeTextColor } from "@/lib/utils/colors";
import { taxTypeLabel } from "@/lib/config/display-labels";
import type { Worded } from "@/lib/config/display-labels/projection-notes";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import type { AccountCategory } from "@/lib/config/account-types";
import type {
  EngineAccumulationYear,
  AccumulationSlot,
} from "@/lib/pure/engine/types";
import {
  getAccountSegments,
  getAllCategories,
  getAccountTypeConfig,
  isOverflowTarget,
} from "@/lib/config/account-types";
import type { TooltipLineItem } from "../types";
import { catDisplayLabel } from "../projection-display";
import { rowTotal } from "@/lib/pure/retirement/row-total";
import {
  percentOf,
  proRateMonths,
  computeAccountSplits,
} from "./projection-columns";
import { balanceItems, balanceTooltip } from "./balance-tooltip.model";
import {
  accountBalanceOf,
  columnYear,
  taxTypeBalanceOf,
  yearBefore,
} from "./column-year.model";
import { yearNotices } from "./year-notices.model";
import { YearNoticesBadge } from "./year-notices-badge";
import type { ProjectionState } from "../projection-table-types";
import {
  renderSimulationCell,
  type RenderSimulationCellOptions,
} from "./projection-table-mc-cell";
import {
  yearAgesTooltip,
  salaryTooltip,
  displaySalary,
  savingsRateTooltip,
  gapDrawnShown,
} from "./projection-table-accum-row.model";
import {
  contributionShown,
  proRateShown,
  savingsRateShown,
} from "./contribution-total.model";
import {
  categoryContributionTooltip,
  overflowContributionTooltip,
} from "./projection-table-accum-contributions.model";
import {
  taxTypeContributionShown,
  taxTypeContributionTooltip,
} from "./tax-type-contribution.model";
import { totalContributionTooltip } from "./projection-table-accum-balances.model";
import { inColumn, inTaxBucket, rowsShown } from "./parts-shown.model";

type AccumulationRowProps = {
  focused?: boolean; // a link landed on this year: scrolled to and ringed
  yr: Worded<EngineAccumulationYear>;
  state: ProjectionState;
  parentCategoryFilter?: string;
  /** Rate counts the employer match (the shared savings-rate switch). */
  rateIncludesMatch?: boolean;
  isPhaseTransition: boolean;
  hasOverride: boolean;
  accumOverrideNotes?: string;
  salaryOverrideNotes?: string | null;
  budgetOverrideNotes?: string | null;
  accumulationBudgetProfileId?: number;
  accumulationBudgetColumn?: number;
  accumulationExpenseOverride?: number;
  people?: { id: number; name: string; birthYear: number }[];
  simulationCellOpts: RenderSimulationCellOptions;
};

/** SAVE, HOLD when nobody saves, and + DRAW when accounts pay in too. */
function GapYearPhase({ yearRow }: { yearRow: EngineAccumulationYear }) {
  return (
    <span>
      {yearRow.savingStopped ? (
        <span className="text-caption font-medium text-sky-600">HOLD</span>
      ) : (
        <span className="text-caption font-medium text-green-700">SAVE</span>
      )}
      {(yearRow.gapDraw?.withdrawal ?? 0) > 0 && (
        <span className="text-caption ml-1 font-medium text-amber-800">
          + DRAW
        </span>
      )}
    </span>
  );
}

/** The portfolio total's tooltip, by tax type. */
function portfolioBalanceTooltip(
  pt: ReturnType<ProjectionState["getPersonYearTotals"]>,
  personFilter: ProjectionState["personFilter"],
  yearRow: EngineAccumulationYear,
  deflate: ProjectionState["deflate"],
  renderTooltip: ProjectionState["renderTooltip"],
  contributionSpecs: ProjectionState["contribSpecs"],
) {
  const ptBalance = pt ? pt.balance : rowTotal(yearRow);
  const items: TooltipLineItem[] = (
    ["preTax", "taxFree", "hsa", "afterTax"] as const
  ).map((b) => {
    const bVal = pt ? pt.byTaxType[b] : yearRow.balanceByTaxType[b];
    return {
      label: taxTypeLabel(b),
      amount: deflate(bVal, yearRow.year, "end"),
      percent: percentOf(bVal, ptBalance),
    };
  });
  return renderTooltip({
    kind: "money",
    header: "Portfolio Balance",
    items,
    proRate: proRateShown(yearRow, personFilter, contributionSpecs, deflate),
  });
}

export function AccumulationRow({
  yr,
  focused = false,
  state,
  parentCategoryFilter,
  rateIncludesMatch = false,
  isPhaseTransition,
  hasOverride,
  accumOverrideNotes,
  salaryOverrideNotes,
  budgetOverrideNotes,
  accumulationBudgetProfileId,
  accumulationBudgetColumn,
  accumulationExpenseOverride,
  people,
  simulationCellOpts,
}: AccumulationRowProps) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  useScrollToFocus(rowRef, focused);
  const {
    accumOverrides,
    balanceView,
    contributionView,
    diagMode: _diagMode,
    personFilter,
    isPersonFiltered,
    personFilterName,
    visibleColumns,
    deflate,
    getPersonYearTotals,
    renderTooltip,
    enginePeople,
    engineSettings,
    enginePerPersonSettings,
    realDefaults: _realDefaults,
    contribSpecs,
    budgetProfileSummaries,
    result,
  } = state;

  if (!result) return null;

  const slotMap = new Map<AccountCategory, AccumulationSlot>(
    yr.slots.map((s) => [s.category, s]),
  );
  const pt = getPersonYearTotals(yr);
  const closing = deflate(pt ? pt.balance : rowTotal(yr), yr.year, "end");
  const gapOut = gapDrawnShown(yr, personFilter);
  const saved = contributionShown(yr, personFilter);
  const rate = savingsRateShown(yr, personFilter, rateIncludesMatch);
  return (
    <tr
      ref={rowRef}
      key={yr.year}
      className={`border-subtle hover:bg-surface-elevated/60 border-b transition-colors ${
        isPhaseTransition
          ? "bg-blue-50 font-medium"
          : hasOverride
            ? "bg-emerald-50"
            : yr.overflowToBrokerage > 0
              ? "bg-amber-50/50"
              : ""
      }`}
    >
      <Tooltip
        content={yearAgesTooltip(state.planYearOf(yr.year), renderTooltip)}
        side="top"
      >
        <td className="py-1.5 pr-2 whitespace-nowrap">
          {yr.year}
          {yr.proRateFraction != null && (
            <Tooltip
              content={`Partial year: only ${proRateMonths(yr.proRateFraction)} of 12 months remain. All values in this row reflect the remaining months, not the full year.`}
              side="right"
              maxWidth={220}
            >
              <span className="text-micro align-super text-blue-500">*</span>
            </Tooltip>
          )}
        </td>
      </Tooltip>
      <td className="px-2 py-1.5">
        <GapYearPhase yearRow={yr} />
      </td>
      <Tooltip
        content={salaryTooltip(
          result,
          yr,
          isPersonFiltered,
          enginePeople,
          personFilter,
          salaryOverrideNotes,
          engineSettings,
          enginePerPersonSettings,
          people,
          deflate,
          renderTooltip,
        )}
        side="top"
      >
        <td className="text-muted px-2 py-1.5 text-right">
          {displaySalary(yr, personFilter, deflate)}
        </td>
      </Tooltip>
      <Tooltip
        content={
          rate.salary > 0
            ? savingsRateTooltip(
                yr,
                rate,
                rateIncludesMatch,
                deflate,
                parentCategoryFilter,
                accumOverrides,
                accumOverrideNotes,
                renderTooltip,
              )
            : undefined
        }
        side="top"
      >
        <td className="text-faint px-2 py-1.5 text-right">
          {rate.salary > 0 ? formatPercent(rate.rate, 1) : "---"}
        </td>
      </Tooltip>
      {contributionView === "account" ? (
        <>
          {getAllCategories()
            .filter(
              (c) =>
                !isOverflowTarget(c) && visibleColumns.contributionCats.has(c),
            )
            .map((cat) => {
              const slot = slotMap.get(cat);
              const rawEmp = slot?.employeeContrib ?? 0;
              const rawMatch = slot?.employerMatch ?? 0;
              const catContribution = pt?.byCategoryContribution[cat];
              const emp = catContribution ? catContribution.employee : rawEmp;
              const match = catContribution ? catContribution.match : rawMatch;
              const total = emp + match;
              // Build per-person breakdown for tooltip
              const catSpecs =
                contribSpecs?.filter((s) => s.category === cat) ?? [];
              const specTotal = catSpecs.reduce(
                (s, sp) => s + (sp.baseAnnual || 0),
                0,
              );
              const catLabel = catDisplayLabel[cat] ?? cat;
              const finalTooltip =
                emp > 0 || match > 0
                  ? categoryContributionTooltip(
                      catSpecs,
                      personFilter,
                      specTotal,
                      rawEmp,
                      deflate,
                      yr,
                      cat,
                      rawMatch,
                      personFilterName,
                      emp,
                      match,
                      renderTooltip,
                      catLabel,
                      slot,
                    )
                  : undefined;
              return (
                <Tooltip key={cat} content={finalTooltip} side="top">
                  <td
                    className={`px-2 py-1.5 text-right ${accountTextColor(cat)}`}
                  >
                    {formatCurrency(deflate(total, yr.year))}
                    {match > 0 && (
                      <span className="text-micro ml-px align-super text-green-700">
                        +m
                      </span>
                    )}
                    {getAccountTypeConfig(cat).hasIrsLimit &&
                      slot?.cappedByAccount && (
                        <Tooltip content="Account cap hit" side="top">
                          <span className="ml-0.5 text-amber-800">^</span>
                        </Tooltip>
                      )}
                  </td>
                </Tooltip>
              );
            })}
          {getAllCategories()
            .filter(
              (c) =>
                isOverflowTarget(c) && visibleColumns.contributionCats.has(c),
            )
            .map((ofCat) => {
              const bSlot = slotMap.get(ofCat);
              const ofSpecs =
                contribSpecs?.filter((s) => s.category === ofCat) ?? [];
              const ofLabel = getAccountTypeConfig(ofCat).displayLabel;
              const ofRawMatch = bSlot?.employerMatch ?? 0;
              // Person filter first; otherwise the slot (already scoped to
              // the page's accounts by filterYearByParentCategory).
              const ofContribution = pt?.byCategoryContribution[ofCat] ?? null;
              const ofEmp = ofContribution
                ? ofContribution.employee
                : (bSlot?.employeeContrib ?? 0);
              const ofMatch = ofContribution
                ? ofContribution.match
                : ofRawMatch;
              const finalOfTooltip =
                bSlot && (ofEmp > 0 || ofMatch > 0)
                  ? overflowContributionTooltip(
                      ofSpecs,
                      personFilter,
                      ofEmp,
                      ofMatch,
                      deflate,
                      yr,
                      ofCat,
                      renderTooltip,
                      ofLabel,
                    )
                  : undefined;
              return (
                <Tooltip key={ofCat} content={finalOfTooltip} side="top">
                  <td
                    className={`px-2 py-1.5 text-right ${accountTextColor(ofCat)}${yr.overflowToBrokerage > 0 ? "font-medium" : ""}`}
                  >
                    {ofEmp + ofMatch > 0
                      ? formatCurrency(deflate(ofEmp + ofMatch, yr.year))
                      : "---"}
                    {ofMatch > 0 && (
                      <span className="text-micro ml-px align-super text-green-700">
                        +m
                      </span>
                    )}
                  </td>
                </Tooltip>
              );
            })}
        </>
      ) : (
        /* Contribution columns by tax type */
        (["preTax", "taxFree", "hsa", "afterTax"] as const)
          .filter((t) => visibleColumns.contributionTaxTypes.has(t))
          .map((bucket) => {
            const shown = taxTypeContributionShown(
              yr,
              personFilter,
              bucket,
              contribSpecs,
              deflate,
            );
            const total = shown.saving + shown.match;
            return (
              <Tooltip
                key={bucket}
                content={taxTypeContributionTooltip(
                  shown,
                  bucket,
                  yr,
                  deflate,
                  renderTooltip,
                )}
                side="top"
              >
                <td
                  className={`px-2 py-1.5 text-right ${taxTypeTextColor(bucket)}`}
                >
                  {total > 0 ? formatCurrency(deflate(total, yr.year)) : "---"}
                  {shown.match > 0 && (
                    <span className="text-micro ml-px align-super text-green-700">
                      +m
                    </span>
                  )}
                </td>
              </Tooltip>
            );
          })
      )}
      <Tooltip
        content={totalContributionTooltip(
          yr,
          personFilter,
          accumulationBudgetProfileId,
          budgetProfileSummaries,
          deflate,
          accumulationExpenseOverride,
          budgetOverrideNotes,
          accumulationBudgetColumn,
          renderTooltip,
          isPersonFiltered,
          personFilterName,
          accumOverrideNotes,
          accumOverrides,
          contribSpecs,
        )}
        side="top"
      >
        <td className="px-2 py-1.5 text-right font-medium">
          {formatCurrency(deflate(saved.ownSaving + saved.match, yr.year))}
          {saved.match > 0 && (
            <span className="text-micro ml-px align-super text-green-700">
              +m
            </span>
          )}
          {gapOut > 0 && (
            <div className="text-caption text-amber-800">
              −{formatCurrency(deflate(gapOut, yr.year))}
            </div>
          )}
        </td>
      </Tooltip>
      {balanceView === "taxType" ? (
        (["preTax", "taxFree", "hsa", "afterTax"] as const)
          .filter((t) => visibleColumns.balanceTaxTypes.has(t))
          .map((bucket) => {
            const balanceOf = taxTypeBalanceOf(bucket, getPersonYearTotals);
            const balance = balanceOf(yr);
            const totalBalance = pt ? pt.balance : rowTotal(yr);
            const pct = percentOf(balance, totalBalance);
            const bucketAccounts = rowsShown(yr, personFilter).filter(
              inTaxBucket(bucket),
            );
            const items = balanceItems(
              computeAccountSplits(bucketAccounts),
              yr.year,
              deflate,
            );
            const column = columnYear({
              yearRow: yr,
              personFilter,
              keep: inTaxBucket(bucket),
              deflate,
              balance,
              prev: yearBefore(result.projectionByYear, yr.year, balanceOf),
            });
            return (
              <BalanceCell
                key={bucket}
                amount={column.endBalance}
                color={taxTypeTextColor(bucket)}
                tooltip={
                  items.length > 0
                    ? renderTooltip(
                        balanceTooltip({
                          label: taxTypeLabel(bucket),
                          percent: pct,
                          yearRow: yr,
                          column,
                          items,
                        }),
                      )
                    : undefined
                }
              />
            );
          })
      ) : (
        <>
          {getAccountSegments()
            .map((seg) => ({
              key: seg.key,
              color: accountTextColor(seg.category),
              label: seg.label,
            }))
            .filter((col) => visibleColumns.balanceAccounts.has(col.key))
            .map((col) => {
              const balanceOf = accountBalanceOf(col.key, getPersonYearTotals);
              const balance = balanceOf(yr);
              const totalBalance = pt ? pt.balance : rowTotal(yr);
              const pct = percentOf(balance, totalBalance);
              const inThisColumn = inColumn(col.key);
              const colIabs = rowsShown(yr, personFilter).filter(inThisColumn);
              const items = balanceItems(
                computeAccountSplits(colIabs),
                yr.year,
                deflate,
              );
              const column = columnYear({
                yearRow: yr,
                personFilter,
                keep: inThisColumn,
                deflate,
                balance,
                prev: yearBefore(result.projectionByYear, yr.year, balanceOf),
              });
              return (
                <BalanceCell
                  key={col.key}
                  amount={column.endBalance}
                  color={col.color}
                  tooltip={
                    items.length > 0
                      ? renderTooltip(
                          balanceTooltip({
                            label: col.label,
                            percent: pct,
                            yearRow: yr,
                            column,
                            items,
                          }),
                        )
                      : undefined
                  }
                />
              );
            })}
        </>
      )}
      <Tooltip
        content={
          rowTotal(yr) > 0
            ? portfolioBalanceTooltip(
                pt,
                personFilter,
                yr,
                deflate,
                renderTooltip,
                contribSpecs,
              )
            : undefined
        }
        side="top"
      >
        <td className="px-2 py-1.5 text-right font-semibold">
          {formatCurrency(closing)}
        </td>
      </Tooltip>
      {renderSimulationCell(yr, closing, simulationCellOpts)}
      <td className="text-caption text-faint border-subtle border-l py-1.5 pl-2 whitespace-nowrap">
        {yr.proRateFraction != null && (
          <Tooltip
            content={`Partial year — only ${proRateMonths(yr.proRateFraction)} months remain. All dollar values in this row show what's left for the year, not a full 12-month amount.`}
            side="left"
            maxWidth={240}
          >
            <span className="text-blue-500">
              {proRateMonths(yr.proRateFraction)}
              /12 mo remaining
            </span>
          </Tooltip>
        )}
        {yr.overflowToBrokerage > 0 && (
          <Tooltip
            content={`Contributions exceeded tax-advantaged limits — ${formatCurrency(deflate(yr.overflowToBrokerage, yr.year))} routed to brokerage, after income tax on any pre-tax pay in it`}
            side="left"
            maxWidth={240}
          >
            <span className="text-amber-800">
              ↗ {formatCurrency(deflate(yr.overflowToBrokerage, yr.year))}{" "}
              overflow
            </span>
          </Tooltip>
        )}
        <YearNoticesBadge
          notices={yearNotices(yr, deflate)}
          renderTooltip={renderTooltip}
        />
      </td>
    </tr>
  );
}
