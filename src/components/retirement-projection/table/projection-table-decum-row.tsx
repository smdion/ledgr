/** Renders a single decumulation-phase table row with withdrawal breakdowns, tax costs, balance columns, and MC cell. */
import React, { useRef } from "react";
import { useScrollToFocus } from "@/components/ui/focus-target";
import { Tooltip } from "@/components/ui/tooltip";
import { BalanceCell } from "./balance-cell";
import { accountTextColor, taxTypeTextColor } from "@/lib/utils/colors";
import { taxTypeLabel, unmetBasisNote } from "@/lib/config/display-labels";
import type { Worded } from "@/lib/config/display-labels/projection-notes";
import { effectiveRateTip } from "@/lib/config/display-labels/projection-table-help";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import type { AccountCategory } from "@/lib/config/account-types";
import type {
  EngineDecumulationYear,
  DecumulationSlot,
} from "@/lib/pure/engine/types";
import type { IndividualAccountYearBalance } from "@/lib/pure/accounts/account-balances.types";
import {
  getAccountSegments,
  getAllCategories,
  ACCOUNT_TYPE_CONFIG,
  isOverflowTarget,
  isQcdEligible,
} from "@/lib/config/account-types";
import type { TooltipLineItem } from "../types";
import { rowTotal } from "@/lib/pure/retirement/row-total";
import { isDepleted } from "../projection-display";
import { lumpSumTotal } from "./lump-sums";
import {
  colKeyParts,
  computeAccountSplits,
  percentOf,
} from "./projection-columns";
import { balanceItems, balanceTooltip } from "./balance-tooltip.model";
import {
  accountBalanceOf,
  columnYear,
  taxTypeBalanceOf,
  yearBefore,
} from "./column-year.model";
import type { ProjectionState } from "../projection-table-types";
import {
  renderSimulationCell,
  type RenderSimulationCellOptions,
} from "./projection-table-mc-cell";
import { buildFullAccountNote } from "./account-notes";
import { yearNotices } from "./year-notices.model";
import { YearNoticesBadge } from "./year-notices-badge";
import { RetirementSalaryCell } from "./retirement-salary-cell";
import { yearAgesTooltip } from "./projection-table-accum-row.model";
import {
  CATEGORY_ORDER,
  categoryCellColor,
  categoryCellText,
  taxTypeCellColor,
  taxTypeCellText,
  slotDebugLine,
} from "./projection-table-decum-row.model";
import {
  lumpSumsShown,
  totalWithdrawalColor,
  totalWithdrawalText,
  withdrawalShown,
} from "./withdrawal-total.model";
import {
  categoryWithdrawalTooltip,
  taxTypeWithdrawalTooltip,
  taxTypeLumpSumTooltip,
} from "./projection-table-decum-withdrawals.model";
import {
  reinvestedAndGivenItems,
  taxTypeMovedItems,
  totalWithdrawalTooltip,
} from "./projection-table-decum-balances.model";
import {
  inColumn,
  inTaxBucket,
  rowsShown,
  shownTotal,
  type ShownPart,
} from "./parts-shown.model";

type DecumulationRowProps = {
  focused?: boolean; // a link landed on this year: scrolled to and ringed
  yearRow: Worded<EngineDecumulationYear>;
  state: ProjectionState;
  parentCategoryFilter?: string;
  isPhaseTransition: boolean;
  hasOverride: boolean;
  decumOverrideNotes?: string;
  salaryOverrideNotes?: string | null;
  budgetOverrideNotes?: string | null;
  simulationCellOpts: RenderSimulationCellOptions;
};

/** The portfolio total's tooltip, by tax type, or depleted. */
function decumPortfolioBalanceTooltip(
  dpt: ReturnType<ProjectionState["getPersonYearTotals"]>,
  yearRow: EngineDecumulationYear,
  personFilter: ProjectionState["personFilter"],
  renderTooltip: ProjectionState["renderTooltip"],
  deflate: ProjectionState["deflate"],
) {
  const tb = dpt ? dpt.balance : rowTotal(yearRow);
  const totalGrowth = shownTotal(yearRow, personFilter, "growth");
  if (isDepleted(tb) && Math.abs(totalGrowth) < 1)
    return renderTooltip({
      kind: "info",
      lines: [
        {
          text: "Balance depleted",
          style: "note",
          color: "gray",
        },
      ],
    });
  const items: TooltipLineItem[] = (
    ["preTax", "taxFree", "hsa", "afterTax"] as const
  ).map((b) => {
    const bVal = dpt ? dpt.byTaxType[b] : yearRow.balanceByTaxType[b];
    return {
      label: taxTypeLabel(b),
      amount: deflate(bVal, yearRow.year, "end"),
      percent: percentOf(bVal, tb),
    };
  });
  return renderTooltip({
    kind: "money",
    header: "Portfolio Balance",
    items,
    growth:
      Math.abs(totalGrowth) > 1
        ? {
            amount: deflate(totalGrowth, yearRow.year),
          }
        : undefined,
  });
}

export function DecumulationRow({
  yearRow: dyr,
  focused = false,
  state,
  parentCategoryFilter: _parentCategoryFilter,
  isPhaseTransition,
  hasOverride,
  decumOverrideNotes,
  salaryOverrideNotes: _salaryOverrideNotes,
  budgetOverrideNotes,
  simulationCellOpts,
}: DecumulationRowProps) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  useScrollToFocus(rowRef, focused);
  const {
    decumOverrides: _decumOverrides,
    balanceView,
    contributionView,
    diagMode,
    personFilter,
    visibleColumns,
    deflate,
    getPersonYearTotals,
    renderTooltip,
    engineSettings,
    withdrawalRoutingMode: _withdrawalRoutingMode,
    engineData,
    result,
    bracketOptimizerResult,
  } = state;
  if (!result) return null;

  // Alias for code extracted from inline — uses `yearRow` throughout
  const yearRow = dyr;

  // The household-wide capacity paragraph is identical for every roth/brokerage
  // row, so it shows on the first qualifying row only. Safe as a local flag:
  // this component renders once per year, synchronously.
  const capacityNote = { shownThisYear: false };

  // Shared by the three withdrawal-by-tax-type/withdrawal-by-account
  // branches below.
  const noteFor = (ia: IndividualAccountYearBalance) =>
    buildFullAccountNote(
      ia,
      yearRow,
      deflate,
      bracketOptimizerResult,
      !capacityNote.shownThisYear,
      () => {
        capacityNote.shownThisYear = true;
      },
    );

  const dSlotMap = new Map<AccountCategory, DecumulationSlot>(
    dyr.slots.map((s) => [s.category, s]),
  );
  const closing = (balance: number) => deflate(balance, yearRow.year, "end");
  const dpt = getPersonYearTotals(yearRow);
  const closingTotal = closing(dpt ? dpt.balance : rowTotal(yearRow));
  const yearLumpSums = dyr.config.lumpSums;
  const cellLumpSums = lumpSumsShown(yearLumpSums, personFilter);
  const totalLumpSum = lumpSumTotal(cellLumpSums);
  const drawnShown = withdrawalShown(yearRow, personFilter);

  // Detect milestone years for row highlighting
  const isSsStartRow =
    result.projectionByYear.find(
      (y) => y.phase === "decumulation" && y.ssIncome > 0,
    )?.year === yearRow.year;
  const isRmdStartRow =
    result.projectionByYear.find(
      (y) => y.phase === "decumulation" && y.rmdAmount > 0,
    )?.year === yearRow.year;

  return (
    <tr
      ref={rowRef}
      key={yearRow.year}
      className={`border-subtle hover:bg-surface-elevated/60 border-b transition-colors ${
        isPhaseTransition
          ? "bg-blue-50 font-medium"
          : hasOverride
            ? "bg-amber-50"
            : isDepleted(yearRow.retirementBalance)
              ? "bg-red-50"
              : isSsStartRow
                ? "bg-teal-50"
                : isRmdStartRow
                  ? "bg-amber-50"
                  : ""
      }`}
    >
      <Tooltip
        content={yearAgesTooltip(state.planYearOf(yearRow.year), renderTooltip)}
        side="top"
      >
        <td className="py-1.5 pr-2">{yearRow.year}</td>
      </Tooltip>
      <td className="px-2 py-1.5">
        <span className="text-caption font-medium text-amber-800">DRAW</span>
      </td>
      <RetirementSalaryCell yearRow={yearRow} state={state} />
      <Tooltip content="No contribution rate during retirement" side="top">
        <td className="text-faint px-2 py-1.5 text-right">---</td>
      </Tooltip>
      {contributionView === "account"
        ? getAllCategories()
            .filter((c) => visibleColumns.contributionCats.has(c))
            .map((cat) => {
              // Its accounts listed; its draws, growth and balance from partsShown.
              const categoryAccounts = rowsShown(yearRow, personFilter).filter(
                (ia) => ia.category === cat,
              );
              const total = (field: "growth" | "balance" | "withdrawal") =>
                shownTotal(
                  yearRow,
                  personFilter,
                  field,
                  (p) => p.category === cat,
                );
              const withdrawal = total("withdrawal");
              const catGrowth = total("growth");
              const catBalance = total("balance");
              return (
                <Tooltip
                  key={cat}
                  content={categoryWithdrawalTooltip(
                    dSlotMap,
                    cat,
                    withdrawal,
                    categoryAccounts,
                    yearRow,
                    deflate,
                    noteFor,
                    cellLumpSums,
                    renderTooltip,
                    catGrowth,
                    catBalance,
                  )}
                  side="top"
                  maxWidth={420}
                >
                  <td
                    className={`px-2 py-1.5 text-right ${categoryCellColor(cellLumpSums, cat, withdrawal)}`}
                  >
                    {categoryCellText(
                      cellLumpSums,
                      cat,
                      withdrawal,
                      deflate,
                      yearRow,
                    )}
                  </td>
                </Tooltip>
              );
            })
        : /* Withdrawal columns by tax type */
          (["preTax", "taxFree", "hsa", "afterTax"] as const)
            .filter((t) => visibleColumns.contributionTaxTypes.has(t))
            .map((bucket) => {
              // Its draws from partsShown, by account type for the tooltip.
              const inThisBucket = inTaxBucket(bucket);
              const drawn = (keep: (part: ShownPart) => boolean) =>
                shownTotal(yearRow, personFilter, "withdrawal", keep);
              const bucketWithdrawal = drawn(inThisBucket);
              const parts = getAllCategories()
                .map((cat) => ({
                  cat,
                  withdrawal: drawn(
                    (p) => inThisBucket(p) && p.category === cat,
                  ),
                }))
                .filter((part) => part.withdrawal > 0);
              // Per-account "why was this account used" breakdown (see
              // buildNote), falling back to the `parts` aggregate below when
              // no individual-account data exists.
              const bucketIabs = rowsShown(yearRow, personFilter).filter(
                inThisBucket,
              );
              const withdrawingAccounts = bucketIabs
                .filter((ia) => (ia.draw?.withdrawal ?? 0) > 0.01)
                .sort((a, b) => {
                  const catDiff =
                    (CATEGORY_ORDER.get(a.category as AccountCategory) ?? 0) -
                    (CATEGORY_ORDER.get(b.category as AccountCategory) ?? 0);
                  if (catDiff !== 0) return catDiff;
                  return (a.ownerName ?? a.name).localeCompare(
                    b.ownerName ?? b.name,
                  );
                });
              return (
                <Tooltip
                  key={bucket}
                  content={
                    parts.length > 0
                      ? taxTypeWithdrawalTooltip(
                          bucket,
                          cellLumpSums,
                          withdrawingAccounts,
                          deflate,
                          yearRow,
                          noteFor,
                          parts,
                          renderTooltip,
                          bucketWithdrawal,
                        )
                      : taxTypeLumpSumTooltip(
                          cellLumpSums,
                          bucket,
                          renderTooltip,
                          deflate,
                          yearRow,
                        )
                  }
                  side="top"
                >
                  <td
                    className={`px-2 py-1.5 text-right ${taxTypeCellColor(cellLumpSums, bucket, bucketWithdrawal)}`}
                  >
                    {taxTypeCellText(
                      cellLumpSums,
                      bucket,
                      bucketWithdrawal,
                      deflate,
                      yearRow,
                    )}
                  </td>
                </Tooltip>
              );
            })}
      <Tooltip
        content={totalWithdrawalTooltip(
          yearRow,
          personFilter,
          dyr,
          yearLumpSums,
          deflate,
          noteFor,
          engineData,
          budgetOverrideNotes,
          isSsStartRow,
          renderTooltip,
          isRmdStartRow,
          engineSettings,
          decumOverrideNotes,
        )}
        side="top"
        maxWidth={460}
      >
        <td
          className={`px-2 py-1.5 text-right font-medium ${totalWithdrawalColor(totalLumpSum, drawnShown, yearRow)}`}
        >
          {totalWithdrawalText(deflate, totalLumpSum, drawnShown, yearRow)}
        </td>
      </Tooltip>
      {balanceView === "taxType" ? (
        (["preTax", "taxFree", "hsa", "afterTax"] as const)
          .filter((t) => visibleColumns.balanceTaxTypes.has(t))
          .map((bucket) => {
            const balanceOf = taxTypeBalanceOf(bucket, getPersonYearTotals);
            const balance = balanceOf(yearRow);
            const dptTotal = dpt ? dpt.balance : rowTotal(yearRow);
            const pct = percentOf(balance, dptTotal);
            const inThisBucket = inTaxBucket(bucket);
            const bucketAccounts = rowsShown(yearRow, personFilter).filter(
              inThisBucket,
            );
            const column = columnYear({
              yearRow,
              personFilter,
              keep: inThisBucket,
              deflate,
              balance,
              prev: yearBefore(
                result.projectionByYear,
                yearRow.year,
                balanceOf,
              ),
            });
            return (
              <BalanceCell
                key={bucket}
                amount={column.endBalance}
                color={taxTypeTextColor(bucket)}
                tooltip={renderTooltip(
                  balanceTooltip({
                    label: taxTypeLabel(bucket),
                    percent: pct,
                    yearRow,
                    column,
                    items: [
                      ...balanceItems(
                        computeAccountSplits(bucketAccounts),
                        yearRow.year,
                        deflate,
                      ),
                      ...taxTypeMovedItems(
                        bucket,
                        yearRow,
                        yearLumpSums,
                        deflate,
                      ),
                    ],
                  }),
                )}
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
              const catKey = colKeyParts(col.key).category;
              const balanceOf = accountBalanceOf(col.key, getPersonYearTotals);
              const bal = balanceOf(yearRow);
              const dptTotalBalance = dpt ? dpt.balance : rowTotal(yearRow);
              const pct = percentOf(bal, dptTotalBalance);
              const inThisColumn = inColumn(col.key);
              const decumulationIabs = rowsShown(yearRow, personFilter).filter(
                inThisColumn,
              );
              const column = columnYear({
                yearRow,
                personFilter,
                keep: inThisColumn,
                deflate,
                balance: bal,
                prev: yearBefore(
                  result.projectionByYear,
                  yearRow.year,
                  balanceOf,
                ),
              });
              return (
                <BalanceCell
                  key={col.key}
                  amount={column.endBalance}
                  color={col.color}
                  tooltip={renderTooltip(
                    balanceTooltip({
                      label: col.label,
                      percent: pct,
                      yearRow,
                      column,
                      items: [
                        ...balanceItems(
                          computeAccountSplits(decumulationIabs),
                          yearRow.year,
                          deflate,
                        ),
                        // By the column's own category, whichever column it maps to.
                        ...reinvestedAndGivenItems(yearRow, deflate, {
                          reinvested: isOverflowTarget(
                            catKey as AccountCategory,
                          ),
                          given: isQcdEligible(catKey),
                        }),
                      ],
                    }),
                  )}
                />
              );
            })}
        </>
      )}
      <Tooltip
        content={decumPortfolioBalanceTooltip(
          dpt,
          yearRow,
          personFilter,
          renderTooltip,
          deflate,
        )}
        side="top"
      >
        <td className="px-2 py-1.5 text-right font-semibold">
          {formatCurrency(Math.max(0, closingTotal))}
        </td>
      </Tooltip>
      {renderSimulationCell(yearRow, closingTotal, simulationCellOpts)}
      <td className="text-caption text-faint border-subtle border-l py-1.5 pl-2 whitespace-nowrap">
        {dyr.taxCost > 0 && (
          <Tooltip
            content={effectiveRateTip(dyr.config.withdrawalRoutingMode)}
            side="left"
            maxWidth={240}
          >
            <span className="text-red-700">
              ~
              {formatCurrency(
                deflate(dyr.taxCost - dyr.ssTaxCost, yearRow.year),
              )}{" "}
              tax ({formatPercent(dyr.effectiveTaxRate, 1)} eff.)
              {dyr.ssTaxCost > 0 && (
                <>
                  {" "}
                  + {formatCurrency(deflate(dyr.ssTaxCost, yearRow.year))} on
                  Social Security
                </>
              )}
            </span>
          </Tooltip>
        )}
        {diagMode && dyr.grossUpFactor != null && (
          <Tooltip
            lines={[
              dyr.withdrawalSized
                ? `Strategy withdrawal: ${formatCurrency(deflate(dyr.projectedExpenses, yearRow.year))} (Social Security on top)`
                : `Expenses: ${formatCurrency(deflate(dyr.projectedExpenses, yearRow.year))}`,
              `SS Income: ${formatCurrency(deflate(dyr.ssIncome ?? 0, yearRow.year))}`,
              `Spending: ${formatCurrency(deflate(dyr.spending, yearRow.year))} (after tax, Social Security included)`,
              `After-tax need: ${formatCurrency(deflate(dyr.afterTaxNeed ?? 0, yearRow.year))}`,
              `Tax rate: ${formatPercent(dyr.effectiveTaxRate, 2)} (trad ${formatPercent(dyr.estTraditionalPortion ?? 0, 0)} of retirement money)`,
              ...(dyr.ssTaxCost > 0
                ? [
                    `Tax on Social Security: ${formatCurrency(deflate(dyr.ssTaxCost, yearRow.year))} (not in the rate)`,
                  ]
                : []),
              `Gross-up: ×${(dyr.grossUpFactor ?? 1).toFixed(3)}`,
              `Target withdrawal: ${formatCurrency(deflate(dyr.targetWithdrawal, yearRow.year))}`,
              `Actual withdrawal: ${formatCurrency(deflate(dyr.totalWithdrawal, yearRow.year))}`,
              ...(dyr.bracketRoom != null
                ? [
                    `Bracket trad cap: ${formatCurrency(deflate(dyr.bracketRoom.traditionalCap, yearRow.year))}`,
                  ]
                : []),
              ...(dyr.unmetNeed != null && dyr.unmetNeed > 0
                ? [
                    `UNMET NEED${unmetBasisNote(dyr.unmetNeedBasis)}: ${formatCurrency(deflate(dyr.unmetNeed, yearRow.year))}`,
                  ]
                : []),
              `Routing: ${dyr.config.withdrawalRoutingMode}`,
              ...(dyr.preWithdrawalAcctBal
                ? getAllCategories()
                    .filter(
                      (c) =>
                        ACCOUNT_TYPE_CONFIG[c as AccountCategory]
                          ?.supportsRothSplit,
                    )
                    .map((c) => {
                      const balance =
                        dyr.preWithdrawalAcctBal![c as AccountCategory];
                      return balance && "roth" in balance
                        ? // eslint-disable-next-line no-restricted-syntax -- type narrowing for untyped API response
                          ` ${c} pre-wd: trad=${formatCurrency(deflate((balance as unknown as Record<string, number>).traditional ?? 0, yearRow.year))}, roth=${formatCurrency(deflate((balance as unknown as Record<string, number>).roth ?? 0, yearRow.year))}`
                        : ` ${c} pre-wd: n/a`;
                    })
                : []),
              ...dyr.slots.map((s) => slotDebugLine(s, deflate, yearRow.year)),
              ...(dyr.rmdAmount > 0
                ? [
                    `RMD: ${formatCurrency(deflate(dyr.rmdAmount, yearRow.year))}${dyr.rmdOverrodeRouting ? " (forced)" : ""}`,
                  ]
                : []),
              ...(dyr.taxableSS > 0
                ? [
                    `Taxable SS: ${formatCurrency(deflate(dyr.taxableSS, yearRow.year))} of ${formatCurrency(deflate(dyr.ssIncome ?? 0, yearRow.year))}`,
                  ]
                : []),
              `LTCG rate: ${formatPercent(dyr.ltcgRate, 0)}`,
              ...(dyr.rothConversionAmount > 0
                ? [
                    `Roth conv: ${formatCurrency(deflate(dyr.rothConversionAmount, yearRow.year))} (tax: ${formatCurrency(deflate(dyr.rothConversionTaxCost, yearRow.year))})`,
                  ]
                : []),
              ...(dyr.strategyAction
                ? [`Strategy: ${dyr.strategyAction}`]
                : []),
              ...(dyr.irmaaCost > 0
                ? [
                    `IRMAA: ${formatCurrency(deflate(dyr.irmaaCost, yearRow.year))}/yr surcharge (${dyr.irmaaPaid ? "on top of your budget" : "in your budget"})`,
                  ]
                : []),
              ...(dyr.acaStatus === "kept"
                ? [
                    `ACA: subsidy preserved (${formatCurrency(deflate(dyr.acaMagiHeadroom, yearRow.year))} headroom)`,
                  ]
                : []),
              ...(dyr.acaStatus === "lost" ? [`ACA: subsidy lost`] : []),
            ]}
            side="left"
            maxWidth={320}
          >
            {/* "diag" sits on the page background, not the dark popup, so it uses
                the theme-tracking blue-300 rather than tipColorClass. */}
            <span className="ml-1 cursor-help text-blue-300">diag</span>
          </Tooltip>
        )}
        <YearNoticesBadge
          notices={yearNotices(dyr, deflate)}
          renderTooltip={renderTooltip}
        />
      </td>
    </tr>
  );
}
