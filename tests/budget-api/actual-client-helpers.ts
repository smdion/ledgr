/** The fetch stub and Actual answers the actual-client parts share. */
import { vi } from "vitest";
import type { BudgetAPIClient } from "@/lib/budget-api/interface";

export const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

export function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  });
}

/**
 * Settles `pending` while the retry backoff (1 s, then 2 s, errors.ts
 * retryWithBackoff) sleeps on a fake clock, so a retried failure costs no
 * real time. The ActualClient block restores real timers after each case.
 */
export async function settleThroughBackoff<T>(pending: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return pending;
}

/** Fakes the timers the retry backoff and the request timeout use. */
export function fakeBackoffClock() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
}

/** Prepare a goal write, then apply it: what a push does per item. */
export async function pushGoal(
  client: BudgetAPIClient,
  categoryId: string,
  shape: "monthly" | "target-balance",
  amount: number,
) {
  const write = await client.prepareGoalWrite(categoryId, shape, amount);
  await write.apply();
}

/** Actual's `/categories` answer listing these ids. */
export function categoryList(...ids: string[]) {
  return jsonResponse({
    data: ids.map((id) => ({ id, name: id, group_id: "g1", hidden: false })),
  });
}

/** A transaction as the wrapper lists one. */
export function actualTx(overrides: Record<string, unknown> = {}) {
  return {
    id: "t1",
    account: "acct-1",
    date: "2026-01-20",
    amount: -5000,
    payee: null,
    category: null,
    notes: "",
    imported_id: null,
    cleared: false,
    reconciled: false,
    subtransactions: [],
    ...overrides,
  };
}

/** `/categories` and `/payees` as the wrapper lists them. */
const CATEGORIES = [
  { id: "groceries", name: "Groceries", group_id: "g1", hidden: false },
  { id: "utilities", name: "Utilities", group_id: "g1", hidden: false },
  { id: "water", name: "Water", group_id: "g1", hidden: false },
  { id: "trash", name: "Trash", group_id: "g1", hidden: false },
];
const PAYEES = [
  { id: "p1", name: "Store", category: null, transfer_acct: null },
  { id: "p-xfer", name: "", category: null, transfer_acct: "a1" },
  { id: "p-imported", name: null, category: null, transfer_acct: null },
];

/** Answers the name lists by URL and hands every other request to `rest`. */
export function withNameLists(
  rest: (url: string, init?: RequestInit) => unknown,
  lists: { categories?: unknown; payees?: unknown } = {},
) {
  return (url: string, init?: RequestInit) => {
    if (url.endsWith("/categories"))
      return jsonResponse(lists.categories ?? { data: CATEGORIES });
    if (url.endsWith("/payees"))
      return jsonResponse(lists.payees ?? { data: PAYEES });
    return rest(url, init);
  };
}
