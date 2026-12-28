/** The accumulation row's contribution columns by account type: a cell's
 *  tooltip. */
import type { AccountCategory } from "@/lib/config/account-types";
import type {
  AccumulationSlot,
  EngineAccumulationYear,
} from "@/lib/pure/engine/types";
import type { ProjectionState } from "../projection-table-types";
import { getAccountTypeConfig } from "@/lib/config/account-types";
import { safeDivide } from "@/lib/utils/math";
import { catDisplayLabel } from "../projection-display";
import { contributionLines } from "./contribution-lines.model";
import { annualShown } from "./contribution-total.model";
import { proRateMonths } from "./projection-columns";

/** One account type's contribution tooltip: what each account part the row
 *  shows took in (contributionLines), and the year's limits on the total.
 *  `saving` is the cell's own saving; `slot` the type's year. */
export function categoryContributionTooltip(
  yearRow: EngineAccumulationYear,
  personFilter: ProjectionState["personFilter"],
  cat: AccountCategory,
  saving: number,
  slot: AccumulationSlot | undefined,
  contributionSpecs: ProjectionState["contribSpecs"],
  deflate: ProjectionState["deflate"],
  renderTooltip: ProjectionState["renderTooltip"],
) {
  const config = getAccountTypeConfig(cat);
  const catLabel = catDisplayLabel[cat] ?? cat;
  const catSpecs = (contributionSpecs ?? []).filter((s) => s.category === cat);
  const annual = annualShown(catSpecs, personFilter);
  return renderTooltip({
    kind: "money",
    header: `${catLabel} Contributions`,
    items: contributionLines(
      yearRow,
      personFilter,
      (part) => part.category === cat,
      catSpecs,
      deflate,
    ),
    taxSplit:
      config.supportsRothSplit &&
      slot &&
      (slot.rothContrib > 0 || slot.traditionalContrib > 0)
        ? {
            traditional: deflate(slot.traditionalContrib, yearRow.year),
            roth: deflate(slot.rothContrib, yearRow.year),
          }
        : undefined,
    rateCeiling:
      yearRow.rateCeilingScale != null &&
      yearRow.rateCeilingScale < 1 &&
      yearRow.rateCeilingScale > 0
        ? {
            uncapped: deflate(
              safeDivide(saving, yearRow.rateCeilingScale),
              yearRow.year,
            ),
            capped: deflate(saving, yearRow.year),
            pct: 1 - yearRow.rateCeilingScale,
          }
        : undefined,
    irsLimit:
      config.hasIrsLimit && slot
        ? {
            category: catLabel,
            limit: deflate(slot.irsLimit, yearRow.year),
            used: deflate(saving, yearRow.year),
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
