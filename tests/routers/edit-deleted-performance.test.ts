/**
 * An edit of a row deleted meanwhile is refused (NOT_FOUND), never answered as saved:
 * performance accounts, their year rows and a snapshot's account rows.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestCallerFor, seedPerformanceAccount } from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { netWorthRouter } from "@/server/routers/net-worth";
import { performanceRouter } from "@/server/routers/performance";

const createTestCaller = createTestCallerFor({
  netWorth: netWorthRouter,
  performance: performanceRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const id = 999_999;
const FLOWS = {
  totalContributions: "0",
  employerContributions: "0",
  distributions: "0",
  rollovers: "0",
  fees: "0",
  yearlyGainLoss: "0",
};
const EDITS: Record<string, (c: Ctx["caller"]) => Promise<unknown>> = {
  "an account's cost basis": (c) =>
    c.performance.updateCostBasis({ performanceAccountId: id, costBasis: "1" }),
  "an account": (c) =>
    c.performance.performanceAccounts.update({
      id,
      institution: "Bank",
      accountType: "brokerage",
      ownershipType: "joint",
      parentCategory: "Portfolio",
    }),
  "a snapshot's account row": (c) =>
    c.netWorth.portfolioSnapshots.updateAccount({ id, label: "Old" }),
};

describe("an account row that's gone", () => {
  let t: Ctx;
  beforeAll(async () => {
    t = await createTestCaller();
  });
  afterAll(() => t.cleanup());

  it.each(Object.keys(EDITS))("refuses an edit of %s", async (name) => {
    await expect(EDITS[name]!(t.caller)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("saves none of an Update Performance form that holds a deleted row", async () => {
    const performanceAccountId = seedPerformanceAccount(t.db);
    const [row] = t.db
      .insert(schema.accountPerformance)
      .values({
        year: 2026,
        institution: "Bank",
        accountLabel: "Bank",
        parentCategory: "Retirement",
        performanceAccountId,
        beginningBalance: "100",
        endingBalance: "100",
        totalContributions: "0",
        yearlyGainLoss: "0",
      })
      .returning()
      .all();
    await expect(
      t.caller.performance.batchUpdateAccounts({
        accounts: [
          { ...FLOWS, id: row!.id, endingBalance: "250" },
          { ...FLOWS, id, endingBalance: "900" },
        ],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const [after] = t.db.select().from(schema.accountPerformance).all();
    expect(Number(after!.endingBalance)).toBe(100);
  });
});
