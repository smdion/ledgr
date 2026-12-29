/** A balance column's year in the projection table. */
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import {
  computeColumnChange,
  type ColumnChangeInput,
} from "@/lib/pure/simulation/column-change";
import type { ProjectionState } from "../projection-table-types";
import { partsShown, type ShownPart } from "./parts-shown.model";
import { colBalance } from "./projection-columns";
import { partMoneyIn } from "@/lib/pure/retirement/own-saving";

type PersonTotals = ProjectionState["getPersonYearTotals"];

/** A tax type's balance in any year, for the person shown or the household. */
export const taxTypeBalanceOf =
  (
    bucket: "preTax" | "taxFree" | "hsa" | "afterTax",
    personTotals: PersonTotals,
  ) =>
  (yearRow: EngineYearProjection): number =>
    (personTotals(yearRow)?.byTaxType ?? yearRow.balanceByTaxType)[bucket];

/** An account column's balance in any year, for the person shown or the household. */
export const accountBalanceOf =
  (columnKey: string, personTotals: PersonTotals) =>
  (yearRow: EngineYearProjection): number => {
    const person = personTotals(yearRow);
    return person
      ? (person.byAccount[columnKey] ?? 0)
      : colBalance(yearRow.balanceByAccount, columnKey);
  };

/** A column's close the year before `year`; null in the plan's first year. */
export function yearBefore(
  years: readonly EngineYearProjection[],
  year: number,
  balanceOf: (yearRow: EngineYearProjection) => number,
): ColumnChangeInput["prev"] {
  const before = years.find((y) => y.year === year - 1);
  return before ? { balance: balanceOf(before), year: before.year } : null;
}

/** A balance column's year over the parts the row shows (partsShown): the
 *  money in (partMoneyIn), growth and money out of the parts `keep` holds,
 *  set against the column's balance and the year before's. */
export function columnYear({
  yearRow,
  personFilter,
  keep,
  deflate,
  balance,
  prev,
}: {
  yearRow: EngineYearProjection;
  personFilter: ProjectionState["personFilter"];
  keep: (part: ShownPart) => boolean;
  deflate: ColumnChangeInput["deflate"];
  balance: number;
  prev: ColumnChangeInput["prev"];
}) {
  const parts = partsShown(yearRow, personFilter).filter(keep);
  const sum = (pick: (part: ShownPart) => number) =>
    parts.reduce((total, part) => total + pick(part), 0);
  return computeColumnChange({
    deflate,
    balance,
    year: yearRow.year,
    prev,
    splitContribution: sum(partMoneyIn),
    splitGrowth: sum((part) => part.growth),
    splitWithdrawal: sum((part) => part.withdrawal),
  });
}
