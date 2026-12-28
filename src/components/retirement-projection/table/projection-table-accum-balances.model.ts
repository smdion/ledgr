/** The accumulation row's contribution total tooltip, from the engine's year. */
import type { EngineAccumulationYear } from "@/lib/pure/engine/types";
import type { ProjectionState } from "../projection-table-types";
import type { TooltipLineItem } from "../types";
import {
  contributionTaxTypeTotals,
  gapDrawnItems,
  gapDrawnShown,
} from "./projection-table-accum-row.model";
import {
  contributionShown,
  ownTotalLabel,
  proRateShown,
} from "./contribution-total.model";
import { formatCurrency } from "@/lib/utils/format";
import { gapUnmetNeedMaterial } from "@/lib/pure/engine";
import { rowsShown, shownTotal } from "./parts-shown.model";
import { spendingSourceLabel } from "./spending-source-label";

/** The contribution total's tooltip: what went in, what came out, growth and budget. */
export function totalContributionTooltip(
  yearRow: EngineAccumulationYear,
  personFilter: ProjectionState["personFilter"],
  accumulationBudgetProfileId: number | undefined,
  budgetProfileSummaries: ProjectionState["budgetProfileSummaries"],
  deflate: ProjectionState["deflate"],
  accumulationExpenseOverride: number | undefined,
  budgetOverrideNotes: string | null | undefined,
  accumulationBudgetColumn: number | undefined,
  renderTooltip: ProjectionState["renderTooltip"],
  isPersonFiltered: ProjectionState["isPersonFiltered"],
  personFilterName: ProjectionState["personFilterName"],
  accumOverrideNotes: string | undefined,
  accumOverrides: ProjectionState["accumOverrides"],
  contributionSpecs: ProjectionState["contribSpecs"],
) {
  const totalGrowth = shownTotal(yearRow, personFilter, "growth");
  const mine = rowsShown(yearRow, personFilter);
  const shown = contributionShown(yearRow, personFilter);
  const empAmount = deflate(shown.ownSaving, yearRow.year);
  const matchAmount = deflate(shown.match, yearRow.year);
  const budgetProfileName = spendingSourceLabel(
    yearRow,
    accumulationExpenseOverride,
    accumulationBudgetProfileId,
    budgetProfileSummaries,
    accumulationBudgetColumn,
    budgetOverrideNotes,
  );
  const inOutItems: TooltipLineItem[] = [];
  if (matchAmount > 0)
    inOutItems.push({
      label: "Match",
      amount: matchAmount,
      color: "green",
    });
  inOutItems.push(...contributionTaxTypeTotals(yearRow, personFilter, deflate));
  // A year a paycheck is gone: money comes out as well as in. When the shown
  // accounts don't hold the whole draw, the household's figures are left out.
  const gap = yearRow.gapDraw;
  const gapScoped =
    !!gap && gapDrawnShown(yearRow, personFilter) < gap.withdrawal - 0.5;
  if (gap) inOutItems.push(...gapDrawnItems(yearRow, mine, deflate));
  const money = (v: number) => formatCurrency(deflate(v, yearRow.year));
  const gapMeta = gap
    ? gap.withdrawal > 0
      ? `A paycheck is gone: pay ${money(gap.pay)}${gap.ssIncome > 0 ? ` and Social Security ${money(gap.ssIncome)}` : ""}, less ${money(gap.taxOnIncome)} tax${gap.paycheckDeductions > 0 ? `, ${money(gap.paycheckDeductions)} of paycheck deductions` : ""} and what's saved, leave spending ${money(gap.need)} short, so it's withdrawn`
      : gap.spendingCut > 0
        ? `A paycheck is gone: you chose not to withdraw, so spending runs ${money(gap.spendingCut)} under budget`
        : undefined
    : undefined;
  return renderTooltip({
    kind: "money",
    header: `${isPersonFiltered ? personFilterName : ownTotalLabel(yearRow, personFilter)}: ${formatCurrency(empAmount)}`,
    meta: gapScoped ? undefined : gapMeta,
    shortfall:
      gap && !gapScoped && gapUnmetNeedMaterial(gap)
        ? { amount: deflate(gap.unmetNeed, yearRow.year) }
        : undefined,
    withdrawals:
      gap && gap.withdrawal > 0 && !gapScoped
        ? {
            amount: deflate(gap.withdrawal, yearRow.year),
            taxCost: deflate(gap.taxCost, yearRow.year),
          }
        : undefined,
    items: inOutItems.length > 0 ? inOutItems : undefined,
    growth:
      Math.abs(totalGrowth) > 1
        ? { amount: deflate(totalGrowth, yearRow.year) }
        : undefined,
    budget: budgetProfileName
      ? {
          profile: budgetProfileName,
          amount: deflate(yearRow.projectedExpenses, yearRow.year),
        }
      : undefined,
    overrideNote:
      accumOverrideNotes &&
      !accumOverrides.some(
        (o) => o.year === yearRow.year && o.contributionRate !== undefined,
      )
        ? `Changed this year: ${accumOverrideNotes}`
        : undefined,
    proRate: proRateShown(yearRow, personFilter, contributionSpecs, deflate),
  });
}
