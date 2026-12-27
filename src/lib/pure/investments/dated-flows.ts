/** Whether a Performance row's money has dates, from its linked accounts' posted
 *  transactions, and what those dates do to its average invested money. Pure. */
import { HALF_CENT } from "@/lib/constants";
import { sumBy } from "@/lib/utils/math";
import type { FillRow } from "./fill-suggestions";
import { flowsSinceFill } from "./flow-suggestions";
import type { YearFlows } from "./return-capital";
import { addShifts, shiftOf, type ReturnPeriod } from "./return-timing";

/** Within $1 or 1% of the recorded figure, whichever is more. */
const matches = (dated: number, recorded: number) =>
  Math.abs(dated - recorded) <=
  Math.max(1, Math.abs(recorded) / 100) + HALF_CENT;

/**
 * How far dating a row's flows moves its average invested money from the midpoint's;
 * null when `feedRows` (its feeds' transactions) don't match its recorded figures.
 * What stays undated within the match counts at mid-period, so it adds nothing.
 */
export function datedShift(
  row: YearFlows,
  feedRows: readonly FillRow[],
  period: ReturnPeriod,
): number | null {
  const dayBefore = `${period.year - 1}-12-31`;
  const inPeriod = feedRows.filter((r) => r.posted <= period.end);
  const { totals, counted } = flowsSinceFill(inPeriod, {}, dayBefore);
  // A deposit that can be a recorded move is a contribution or a rollover. Both
  // count alike from their day, so it fills the recorded contributions first.
  const { contributions: either } = flowsSinceFill(
    inPeriod.filter((r) => r.recordedMoveFrom !== null),
    {},
    dayBefore,
  ).totals;
  const settled = totals.contributions - either;
  const contributed = Math.min(
    either,
    Math.max(0, row.totalContributions - settled),
  );
  if (
    !matches(settled + contributed, row.totalContributions) ||
    !matches(totals.rollovers + either - contributed, row.rollovers) ||
    !matches(totals.distributions, row.distributions)
  )
    return null;
  const feesDated = matches(totals.fees, row.fees);
  return sumBy(
    inPeriod.filter((r) => r.id in counted && (feesDated || r.kind !== "fee")),
    (r) => shiftOf(r.amount, r.posted, period),
  );
}

/** A category row's shift: its accounts' added, when their flows are the
 *  row's own. A row holding other money has no dates for it. */
export function categoryShift(
  row: YearFlows,
  accounts: readonly (YearFlows & { dated: { shift: number | null } })[],
): number | null {
  const flows = ["totalContributions", "distributions", "rollovers"] as const;
  return flows.every((f) =>
    matches(
      sumBy(accounts, (a) => a[f]),
      row[f],
    ),
  )
    ? addShifts(accounts.map((a) => a.dated.shift))
    : null;
}
