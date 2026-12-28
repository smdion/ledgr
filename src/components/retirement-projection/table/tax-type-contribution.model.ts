/** A working-year row's contribution cell for one tax type: what the parts
 *  the row shows in that bucket took in, and the cell's tooltip. */
import type { EngineAccumulationYear } from "@/lib/pure/engine/types";
import { taxTypeLabel } from "@/lib/config/display-labels";
import type { ProjectionState } from "../projection-table-types";
import type { TooltipLineItem } from "../types";
import { proRateMonths } from "./projection-columns";
import { filterSpecsForBucket } from "./bucket-slots";
import { contributionLines } from "./contribution-lines.model";
import { annualShown } from "./contribution-total.model";
import { inTaxBucket, moneyInShown } from "./parts-shown.model";

type TaxBucket = "preTax" | "taxFree" | "hsa" | "afterTax";

/** The cell's money, as the row's Total counts it, and its tooltip lines. */
export type TaxTypeContributionShown = {
  /** Own saving (ownSaving: the ramp apart). */
  saving: number;
  match: number;
  /** The bucket's lines (contributionLines). */
  items: TooltipLineItem[];
  /** A full year of the specs paying the shown parts (annualShown). */
  annual: number | undefined;
};

/** One tax type's contribution cell: the parts the row shows (partsShown)
 *  in the bucket their tax type books to (inTaxBucket), as the balance
 *  cells and the Total read them. */
export function taxTypeContributionShown(
  yearRow: EngineAccumulationYear,
  personFilter: ProjectionState["personFilter"],
  bucket: TaxBucket,
  contributionSpecs: ProjectionState["contribSpecs"],
  deflate: ProjectionState["deflate"],
): TaxTypeContributionShown {
  const inBucket = inTaxBucket(bucket);
  return {
    ...moneyInShown(yearRow, personFilter, inBucket),
    items: contributionLines(
      yearRow,
      personFilter,
      inBucket,
      contributionSpecs,
      deflate,
    ),
    annual: annualShown(
      filterSpecsForBucket(contributionSpecs ?? [], bucket),
      personFilter,
    ),
  };
}

/** One tax type's contribution tooltip; none when no part took money in. */
export function taxTypeContributionTooltip(
  shown: TaxTypeContributionShown,
  bucket: TaxBucket,
  yearRow: EngineAccumulationYear,
  deflate: ProjectionState["deflate"],
  renderTooltip: ProjectionState["renderTooltip"],
) {
  const { saving, match, items, annual } = shown;
  if (items.length === 0) return undefined;
  return renderTooltip({
    kind: "money",
    header: `${taxTypeLabel(bucket)} Contributions`,
    items,
    total:
      items.length > 1
        ? {
            label: "Total",
            amount: deflate(saving, yearRow.year),
            match: match > 0 ? deflate(match, yearRow.year) : undefined,
          }
        : undefined,
    proRate:
      yearRow.proRateFraction != null && annual !== undefined && annual > 0
        ? {
            months: proRateMonths(yearRow.proRateFraction),
            annualAmount: deflate(annual, yearRow.year),
            proRatedAmount: deflate(saving, yearRow.year),
          }
        : undefined,
  });
}
