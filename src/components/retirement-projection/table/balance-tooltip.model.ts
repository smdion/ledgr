/** A balance column's tooltip in the projection table, by account or by tax type. */
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import { formatCurrency, returnText } from "@/lib/utils/format";
import type { ProjectionState } from "../projection-table-types";
import type { AccountSplit, TooltipData, TooltipLineItem } from "../types";
import type { columnYear } from "./column-year.model";
import { itemTaxType, percentOf } from "./projection-columns";

/** Each account's closing balance, with the money in, growth and money out over $1. */
export function balanceItems(
  splits: AccountSplit[],
  year: number,
  deflate: ProjectionState["deflate"],
): TooltipLineItem[] {
  const total = splits.reduce((sum, split) => sum + split.balance, 0);
  return splits.map((split) => {
    const flows: TooltipLineItem[] = [];
    if (split.contribution > 1)
      flows.push({
        label: "contrib",
        amount: deflate(split.contribution, year),
        prefix: "+",
        color: "green",
      });
    if (Math.abs(split.growth) > 1)
      flows.push({
        label: "growth",
        amount: deflate(split.growth, year),
        prefix: split.growth >= 0 ? "+" : undefined,
        color: split.growth >= 0 ? "blue" : "red",
      });
    if (split.withdrawal > 1)
      flows.push({
        label: "withdrawn",
        amount: deflate(split.withdrawal, year),
        prefix: "-",
        color: "red",
      });
    return {
      label: split.name,
      amount: deflate(split.balance, year, "end"),
      percent: percentOf(split.balance, total),
      taxType: itemTaxType(split.category, split.taxType),
      sub: flows.length > 0 ? flows : undefined,
    };
  });
}

/** Where the column started and ended the year, its change, and what `items` list. The flows
 *  aren't shown as a sum of the change: in Today's $ a balance has the prices of the day it
 *  closes and a flow its year's, and money also moves between accounts. */
export function balanceTooltip({
  label,
  percent,
  yearRow,
  column,
  items,
}: {
  label: string;
  percent: number;
  yearRow: EngineYearProjection;
  column: ReturnType<typeof columnYear>;
  items: TooltipLineItem[];
}): TooltipData {
  return {
    kind: "money",
    header: `${label}: ${percent}% of investments`,
    meta: `${yearRow.year} · ${returnText(yearRow)}`,
    meta2: `Start of year: ${formatCurrency(column.startBalance)} → End of year: ${formatCurrency(column.endBalance)}`,
    items: items.length > 0 ? items : undefined,
    withdrawals:
      column.displayWithdrawal > 0
        ? { amount: column.displayWithdrawal }
        : undefined,
    yearChange: { total: column.endBalance, change: column.displayChange },
  };
}
