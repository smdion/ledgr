/** A retired or gap year's standard deduction, grown to the year. */
import { yearMagi } from "@/lib/pure/tax/year-income";
import { growAmount } from "../bracket-growth";
import { deductionsOnMagi } from "./deductions-on-magi";
import type { ProjectionContext, ProjectionLoopState } from "./types";

/** The base deduction plus the §63(f) senior add-on, grown from the limits year, then the OBBBA
 *  senior deduction (not indexed) on top: phased out on the last recorded year's MAGI, or the
 *  opening year's own with none (`runOpeningYears`). */
export function yearStandardDeduction(
  input: ProjectionContext["input"],
  of: Parameters<typeof deductionsOnMagi>[1],
  state: Pick<ProjectionLoopState, "taxYears" | "openingSeniorDeduction">,
  taxGrowth: number,
) {
  const last = [...state.taxYears.values()].at(-1);
  const magi = last ? yearMagi(last, "seniorDeduction") : 0;
  const onMagi = deductionsOnMagi(input, of, magi);
  const seniorDeduction = last
    ? onMagi.seniorDeduction
    : state.openingSeniorDeduction;
  // The senior deduction isn't CPI-indexed: added after the rest is grown.
  const grownBaseAndAddOn = growAmount(onMagi.standardDeduction, taxGrowth);
  const grownStandardDeduction =
    grownBaseAndAddOn != null
      ? grownBaseAndAddOn + seniorDeduction
      : grownBaseAndAddOn;

  return { grownStandardDeduction };
}
