/** A contribution tooltip's lines: what each account part a working-year row
 *  shows took in that year. */
import type { EngineAccumulationYear } from "@/lib/pure/engine/types";
import { getDisplayConfig } from "@/lib/config/account-types";
import type { ProjectionState } from "../projection-table-types";
import type { TooltipLineItem } from "../types";
import { catDisplayLabel } from "../projection-display";
import { ownSaving } from "@/lib/pure/retirement/own-saving";
import { itemTaxType } from "./projection-columns";
import { ownerAccountLabel } from "./account-notes";
import {
  partsShown,
  rowsShown,
  specsShown,
  type ShownPart,
} from "./parts-shown.model";

/** What an account type's employer money is called: the sub-type's word
 *  (an ESPP's "disc.") when the shown specs bringing it in (specsShown)
 *  share one sub-type, else the account type's. A part names no sub-type. */
function employerMoneyLabel(
  category: string,
  specs: NonNullable<ProjectionState["contribSpecs"]>,
  personFilter: ProjectionState["personFilter"],
): string {
  const subTypes = new Set(
    specsShown(specs, personFilter)
      .filter((sp) => sp.category === category && (sp.matchAnnual ?? 0) > 0)
      .map((sp) => (sp.name !== category ? sp.name : undefined)),
  );
  const [only] = subTypes;
  return getDisplayConfig(category, subTypes.size === 1 ? only : undefined)
    .employerMatchLabel;
}

/** One line per account row in the column (`keep`) that took money in: its
 *  own saving (ownSaving: the ramp apart) and its match, deflated. By part
 *  when the year lists no rows. */
export function contributionLines(
  yearRow: EngineAccumulationYear,
  personFilter: ProjectionState["personFilter"],
  keep: (part: Pick<ShownPart, "category" | "taxType">) => boolean,
  contributionSpecs: ProjectionState["contribSpecs"],
  deflate: ProjectionState["deflate"],
): TooltipLineItem[] {
  const rows = rowsShown(yearRow, personFilter).filter(keep);
  const lines =
    rows.length > 0
      ? rows.map((ia) => ({ label: ownerAccountLabel(ia), part: ia }))
      : partsShown(yearRow, personFilter)
          .filter(keep)
          .map((part) => ({
            label: catDisplayLabel[part.category] ?? part.category,
            part,
          }));
  return lines
    .filter(({ part }) => ownSaving(part) > 0 || part.employerMatch > 0)
    .map(({ label, part }) => ({
      label,
      amount: deflate(ownSaving(part), yearRow.year),
      taxType: itemTaxType(part.category, part.taxType),
      match:
        part.employerMatch > 0
          ? deflate(part.employerMatch, yearRow.year)
          : undefined,
      matchLabel: employerMoneyLabel(
        part.category,
        contributionSpecs ?? [],
        personFilter,
      ),
    }));
}
