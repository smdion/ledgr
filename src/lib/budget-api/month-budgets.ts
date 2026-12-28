/** Past months' budgeted amounts, read a few months at a time from either budget app. */
import type { MonthBudget } from "@/lib/pure/budget/month-budget";
import type { BudgetMonthDetail } from "./types";

/** At most this many requests to a budget app at once: Actual's wrapper reloads
 *  the budget per request and struggles when many run together. */
const REQUEST_BATCH_SIZE = 10;

/** What `fn` gives for each of `items`, in their order, run REQUEST_BATCH_SIZE at a time. */
export async function inBatches<T, R>(
  items: readonly T[],
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += REQUEST_BATCH_SIZE) {
    const batch = items.slice(i, i + REQUEST_BATCH_SIZE);
    results.push(...(await Promise.all(batch.map(fn))));
  }
  return results;
}

/** A client's `getMonthBudgets`: the months `list` says the app holds ("YYYY-MM", with or
 *  without a day), each read by `read`. A month the app doesn't hold is left out. */
export function monthBudgetsBy(
  list: () => Promise<readonly string[]>,
  read: (month: string) => Promise<BudgetMonthDetail>,
) {
  return async (wanted: readonly string[]): Promise<MonthBudget[]> => {
    const held = new Set((await list()).map((month) => month.slice(0, 7)));
    return inBatches(
      wanted.filter((month) => held.has(month)),
      async (month) => {
        const { categories } = await read(`${month}-01`);
        return {
          month,
          categories: categories.map(({ id, name, groupName, budgeted }) => ({
            id,
            name,
            groupName,
            budgeted,
          })),
        };
      },
    );
  };
}
