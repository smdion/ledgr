/** The decumulation row's withdrawal total tooltip, and the lines a balance tooltip adds for money
 *  that is no account's own, from the engine's year with the page's formatters. */
import type { EngineDecumulationYear } from "@/lib/pure/engine/types";
import type { IndividualAccountYearBalance } from "@/lib/pure/accounts/account-balances.types";
import type { ProjectionState } from "../projection-table-types";
import type { TooltipLineItem } from "../types";
import { formatRmdDivisorDetail } from "../projection-display";
import { buildStrategyEventStyle } from "../strategy-event-style";
import { lumpSumsForBucket } from "./lump-sums";
import { formatCurrency } from "@/lib/utils/format";
import { isAfterTaxType, isPreTaxType } from "@/lib/config/account-types";
import {
  reinvestedItems,
  totalWithdrawalItems,
} from "./projection-table-decum-row.model";
import { withdrawnShown } from "./withdrawal-total.model";
import { shownTotal } from "./parts-shown.model";
import { spendingSourceLabel } from "./spending-source-label";

/** The withdrawal total's tooltip: draws, Social Security, RMD, budget. */
export function totalWithdrawalTooltip(
  yearRow: EngineDecumulationYear,
  personFilter: ProjectionState["personFilter"],
  dyr: EngineDecumulationYear,
  yearLumpSums: EngineDecumulationYear["config"]["lumpSums"],
  deflate: ProjectionState["deflate"],
  noteFor: (ia: IndividualAccountYearBalance) => {
    note?: string;
    noteLocked?: boolean;
  },
  projection: ProjectionState["engineData"],
  budgetOverrideNotes: string | null | undefined,
  isSsStartRow: boolean,
  renderTooltip: ProjectionState["renderTooltip"],
  isRmdStartRow: boolean,
  engineSettings: ProjectionState["engineSettings"],
  decumOverrideNotes: string | undefined,
) {
  const items = totalWithdrawalItems(
    yearRow,
    personFilter,
    yearLumpSums,
    deflate,
    noteFor,
  );
  const totalGrowth = shownTotal(yearRow, personFilter, "growth");
  const spent = projection?.result ? projection : undefined;
  const budgetProfileName = spendingSourceLabel(
    dyr,
    spent?.decumulationExpenseOverride ?? undefined,
    spent?.decumulationBudgetProfileId ?? undefined,
    spent?.budgetProfileSummaries,
    spent?.decumulationBudgetColumn,
    budgetOverrideNotes,
  );
  // SS/RMD context for withdrawal tooltip
  const hasSs = dyr.ssIncome > 0;
  const hasRmd = dyr.rmdAmount > 0;
  const ssBreakdown = dyr.ssIncomeByPerson?.filter((e) => e.amount > 0);
  const ssDetail =
    ssBreakdown && ssBreakdown.length > 1
      ? ssBreakdown
          .map(
            (e) =>
              `${e.personName}: ${formatCurrency(deflate(e.amount, yearRow.year))}`,
          )
          .join(", ")
      : null;
  const ssMeta = isSsStartRow
    ? `Social Security begins — ${formatCurrency(deflate(dyr.ssIncome, yearRow.year))}/yr${ssDetail ? ` (${ssDetail})` : ""}`
    : hasSs
      ? `Incl. SS income — ${formatCurrency(deflate(dyr.ssIncome, yearRow.year))}/yr${ssDetail ? ` (${ssDetail})` : ""}`
      : undefined;
  // Full RMD status (checkmark/shortfall/excess wording), matching the chart
  // tooltip (tooltip-renderer.tsx); the checkmark shows whenever the RMD was met.
  const rmdShortfallAmount = dyr.rmdShortfallAmount ?? 0;
  const rmdExcessAmount = dyr.rmdExcessAmount ?? 0;
  const rmdSatisfied = rmdShortfallAmount <= 0;
  const part = (amount: number | undefined) =>
    amount !== undefined && amount > 0
      ? deflate(amount, yearRow.year)
      : undefined;
  return renderTooltip({
    kind: "money",
    header: "Total Withdrawals",
    meta: ssMeta,
    reinvested: reinvestedItems(dyr, deflate),
    shortfall: dyr.unmetNeedMaterial
      ? {
          amount: deflate(dyr.unmetNeed ?? 0, yearRow.year),
          basis: dyr.unmetNeedBasis,
          nonRetirementAmount: part(dyr.nonRetirementShortfall),
          penaltyAvoidedAmount: part(dyr.penaltyAvoidedShortfall),
        }
      : undefined,
    rmd: hasRmd
      ? {
          amount: deflate(dyr.rmdAmount, yearRow.year),
          isStartYear: isRmdStartRow,
          satisfiedNotably: rmdSatisfied,
          shortfallAmount: deflate(rmdShortfallAmount, yearRow.year),
          excessAmount: deflate(rmdExcessAmount, yearRow.year),
          qcdAmount:
            (dyr.qcdAmount ?? 0) > 0
              ? deflate(dyr.qcdAmount!, yearRow.year)
              : undefined,
          divisorDetail: formatRmdDivisorDetail(dyr, deflate, yearRow.year),
        }
      : undefined,
    strategyEvent: (() => {
      if (!dyr.strategyAction) return undefined;
      const style = buildStrategyEventStyle(engineSettings)[dyr.strategyAction];
      return style
        ? { color: style.color, text: style.tooltipText }
        : undefined;
    })(),
    items: items.length > 0 ? items : undefined,
    growth:
      Math.abs(totalGrowth) > 1
        ? {
            amount: deflate(totalGrowth, yearRow.year),
          }
        : undefined,
    ...withdrawnShown(
      yearRow,
      personFilter,
      deflate,
      ssMeta != null ||
        hasRmd ||
        dyr.unmetNeedMaterial === true ||
        (budgetProfileName != null && !dyr.withdrawalSized) ||
        yearLumpSums.length > 0,
    ),
    // A withdrawal-sized year isn't driven by the budget.
    budget:
      budgetProfileName && !dyr.withdrawalSized
        ? {
            profile: budgetProfileName,
            amount: deflate(dyr.projectedExpenses, yearRow.year),
          }
        : undefined,
    overrideNote: decumOverrideNotes
      ? `Changed this year: ${decumOverrideNotes}`
      : undefined,
  });
}

/** A balance column's lines for money the year reinvested into it and gave to charity from it. */
export function reinvestedAndGivenItems(
  yearRow: EngineDecumulationYear,
  deflate: ProjectionState["deflate"],
  holds: { reinvested: boolean; given: boolean },
): TooltipLineItem[] {
  const given = yearRow.qcdAmount;
  return [
    ...(holds.reinvested ? reinvestedItems(yearRow, deflate) : []),
    ...(holds.given && given > 0.01
      ? [
          {
            label: "QCD to charity (excluded from taxable income)",
            amount: deflate(given, yearRow.year),
            prefix: "-" as const,
            color: "violet" as const,
          },
        ]
      : []),
  ];
}

/** A tax type's lines for money that is no account's own: lump sums, the money reinvested
 *  (it lands in after-tax) and QCDs (they leave pre-tax). */
export function taxTypeMovedItems(
  bucket: "preTax" | "taxFree" | "hsa" | "afterTax",
  yearRow: EngineDecumulationYear,
  yearLumpSums: EngineDecumulationYear["config"]["lumpSums"],
  deflate: ProjectionState["deflate"],
): TooltipLineItem[] {
  return [
    ...lumpSumsForBucket(yearLumpSums, bucket).map((lumpSum) => ({
      label: lumpSum.label ?? "Lump sum",
      amount: deflate(lumpSum.amount, yearRow.year),
      prefix: "+" as const,
      color: "emerald" as const,
    })),
    ...reinvestedAndGivenItems(yearRow, deflate, {
      reinvested: isAfterTaxType(bucket),
      given: isPreTaxType(bucket),
    }),
  ];
}
