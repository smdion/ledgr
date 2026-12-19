/** A retirement year's shortfall judged: spending's own part, and the year's with its expense. */
import { roundToCents } from "../../../utils/math";

/** The year fails past `floor`, the recurring need's. `byDesign` is the tax and penalty a
 *  no-gross-up household leaves spending short of by choice: it nets out of spending's gap
 *  only, never out of an unmet expense. */
export function judgeShortfall(
  /** Spending's gap, the IRMAA the year couldn't pay, and the expense's unmet money. */
  gap: { spending: number; unpaid: number; expense: number },
  byDesign: number,
  floor: number,
) {
  const spendingShortfall = roundToCents(gap.spending + gap.unpaid);
  const fundingShortfall = roundToCents(spendingShortfall + gap.expense);
  const explained = roundToCents(Math.min(byDesign, gap.spending));
  const netSpending = roundToCents(Math.max(0, spendingShortfall - explained));
  const unmetNeedMaterial = roundToCents(netSpending + gap.expense) > floor;
  const spendingUnmet = netSpending > floor;
  return {
    fundingShortfall,
    unmetNeedMaterial,
    netUnmetNeed: spendingUnmet ? netSpending : undefined,
    /** The draw fell short of what spending asked of it, unpaid IRMAA aside. */
    strategyUnmet: roundToCents(gap.spending - explained) > floor,
    /** The year fails on its expense alone: its spending is met. */
    expenseAlone: unmetNeedMaterial && !spendingUnmet,
  };
}
