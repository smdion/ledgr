/** Which YNAB targets a push can write its amount to, by what `goal_target`
 *  means there (YNAB API spec: `goal_type`, `goal_cadence`). */
import type { GoalShape } from "@/lib/config/budget-apps";
import type { YnabCategory } from "./ynab-schemas";

/** A spending target due every month, not weekly, yearly or every N months. */
function isMonthlySpending(c: YnabCategory): boolean {
  return (
    c.goal_type === "NEED" &&
    c.goal_cadence === 1 &&
    (c.goal_cadence_frequency ?? 1) === 1
  );
}

/** Whether the category's target takes an amount of this shape. Any other
 *  target, and a type this version doesn't know, is left alone. */
export const TAKES_GOAL_SHAPE: Record<GoalShape, (c: YnabCategory) => boolean> =
  {
    /** No target yet, or one repeating every month. */
    monthly: (c) =>
      c.goal_target == null || c.goal_type === "MF" || isMonthlySpending(c),
    /** A balance to hold: target balance (by date or not), or a monthly refill
     *  up to it. YNAB makes an amount sent to a category with no target a
     *  monthly one, asking for all of it each month, so that isn't written. */
    "target-balance": (c) =>
      c.goal_type === "TB" ||
      c.goal_type === "TBD" ||
      (isMonthlySpending(c) && c.goal_needs_whole_amount === false),
  };
