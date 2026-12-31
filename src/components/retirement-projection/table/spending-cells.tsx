/** The year table's Spending and Gap to Retirement budget columns, and the budget line above it. */
import { HelpTip } from "@/components/ui/help-tip";
import { Tooltip } from "@/components/ui/tooltip";
import {
  FIRST_YEAR_BUDGET_LINE,
  SPENDING_COLUMNS,
} from "@/lib/config/display-labels/projection-table-help";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import { firstYearSpending } from "@/lib/pure/retirement/first-year-spending";
import { spendingYears } from "@/lib/pure/retirement/spending-years";
import { spendingAgainstBudget } from "@/lib/pure/retirement/strategy-spending";
import { formatCurrency, TILE_MONEY_DECIMALS } from "@/lib/utils/format";
import type { ProjectionState } from "../projection-table-types";

type Deflate = ProjectionState["deflate"];

/** The two column headers. */
export function SpendingHeaders() {
  return (
    <>
      <th className="text-muted border-subtle border-l px-2 py-1.5 text-right font-medium">
        {SPENDING_COLUMNS.spending}
        <HelpTip text={SPENDING_COLUMNS.spendingTip} />
      </th>
      <th className="text-muted px-2 py-1.5 text-right font-medium">
        {SPENDING_COLUMNS.gap}
        <HelpTip text={SPENDING_COLUMNS.gapTip} />
      </th>
    </>
  );
}

/** A gap with its sign: the sign, not the colour, says which side of the budget it is. */
function signedGap(gap: number) {
  const sign = gap > 0 ? "+" : gap < 0 ? "−" : "";
  return `${sign}${formatCurrency(Math.abs(gap))}`;
}

/** A year's two cells: the household's, whichever person the table shows. A dash in a year that
 *  spends nothing from the plan (a working year). */
export function SpendingCells({
  yearRow,
  deflate,
}: {
  yearRow: EngineYearProjection;
  deflate: Deflate;
}) {
  const [retired] = spendingYears([yearRow]);
  if (!retired)
    return (
      <>
        <td className="text-faint border-subtle border-l px-2 py-1.5 text-right">
          —
        </td>
        <td className="text-faint px-2 py-1.5 text-right">—</td>
      </>
    );
  const { spending, budget, gap } = spendingAgainstBudget(retired);
  const shown = (amount: number) => deflate(amount, retired.year);
  return (
    <>
      <td className="border-subtle border-l px-2 py-1.5 text-right">
        {formatCurrency(shown(spending))}
      </td>
      <Tooltip
        content={SPENDING_COLUMNS.budgetFor(
          retired.year,
          formatCurrency(shown(budget)),
        )}
        side="top"
      >
        <td
          className={`px-2 py-1.5 text-right ${gap < 0 ? "text-amber-800" : "text-muted"}`}
        >
          {signedGap(shown(gap))}
        </td>
      </Tooltip>
    </>
  );
}

/** The first retirement year's budget and, when the strategy sizes spending from the balance,
 *  what it would spend. */
export function FirstYearBudgetLine({
  years,
  deflate,
  dollarMode,
}: {
  years: readonly EngineYearProjection[];
  deflate: Deflate;
  dollarMode: ProjectionState["dollarMode"];
}) {
  const first = firstYearSpending(years);
  if (!first) return null;
  const amount = (value: number) => (
    <span className="text-primary font-medium tabular-nums">
      {formatCurrency(deflate(value, first.year), TILE_MONEY_DECIMALS)}
    </span>
  );
  return (
    <p className="text-muted mb-2 text-sm">
      {FIRST_YEAR_BUDGET_LINE.budget(first.year)} {amount(first.budget)}{" "}
      {FIRST_YEAR_BUDGET_LINE.aYear}
      {first.fromBalance && (
        <>
          {" "}
          {FIRST_YEAR_BUDGET_LINE.atThisBalance} {amount(first.spending)}.
          <HelpTip
            maxWidth={280}
            text={FIRST_YEAR_BUDGET_LINE.tip(
              first.year,
              dollarMode === "nominal" ? "future" : "today's",
            )}
          />
        </>
      )}
    </p>
  );
}
