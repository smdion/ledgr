/** What the linked budget app says is spent of this month's budget, over the linked categories.
 *  Null with no budget app, no linked category or nothing budgeted. */
import { safeDivide, sumBy } from "@/lib/utils/math";

export function spentThisMonth(
  app:
    | {
        service: string | null;
        actuals: readonly { budgeted: number; activity: number }[];
      }
    | undefined,
): { spent: number; budgeted: number; share: number } | null {
  if (!app?.service) return null;
  const budgeted = sumBy(app.actuals, (a) => a.budgeted);
  const spent = sumBy(app.actuals, (a) => Math.max(0, -a.activity));
  const share = safeDivide(spent, budgeted, null);
  return share === null ? null : { spent, budgeted, share };
}
