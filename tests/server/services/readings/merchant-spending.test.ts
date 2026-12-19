/**
 * merchantSpendingReading shares an older year's fetch through the request scope only for
 * calls on the scope's own db. A call on another db (a transaction) fetches its own.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

// No helpers/setup-mocks: its own @/lib/budget-api mock would replace this one.
const m = vi.hoisted(() => ({ fetches: 0 }));

vi.mock("@/lib/budget-api", () => ({
  getActiveBudgetApi: async () => "ynab",
  cacheGet: async () => ({ data: [], fetchedAt: new Date(2026, 0, 10) }),
  getClientForService: async () => {
    m.fetches += 1;
    return { getTransactions: async () => [] };
  },
}));
vi.mock("@/server/services/budget/spend-groups", () => ({
  cachedSpendGroups: async () => [],
}));

import { oldestSearchYear } from "@/lib/pure/budget/merchant-spend";
import {
  createReadMemo,
  createRequestScope,
} from "@/server/data/request-scope";
import { merchantSpendingReading } from "@/server/services/readings/merchant-spending";

const input = { search: "Example Grocer", fromYear: oldestSearchYear(2026) };

describe("merchantSpendingReading's shared older fetch", () => {
  const scopeDb = { name: "the request's db" };
  const scope = createRequestScope(
    scopeDb as never,
    new Date(2026, 0, 15),
    null,
    createReadMemo(),
  );
  beforeEach(() => {
    m.fetches = 0;
  });

  it("calls on the scope's db share one fetch", async () => {
    const ctx = { db: scopeDb as never, scope };
    await merchantSpendingReading(ctx, input);
    await merchantSpendingReading(ctx, input);
    expect(m.fetches).toBe(1);
  });

  it("a call on another db fetches its own each time", async () => {
    const ctx = { db: { name: "a transaction" } as never, scope };
    await merchantSpendingReading(ctx, input);
    await merchantSpendingReading(ctx, input);
    expect(m.fetches).toBe(2);
  });
});
