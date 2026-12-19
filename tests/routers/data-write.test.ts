/**
 * Every tRPC mutation, a failed one included, clears buildYearEndHistory's
 * short-lived cache (trpc.ts → dataWrite), so a read right after a write is
 * never served from history built before it.
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import { createTestCallerFor, adminSession } from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import * as appSchema from "@/lib/db/schema";
import { adminProcedure, createTRPCRouter } from "@/server/trpc";
import { buildYearEndHistory } from "@/server/services/net-worth/year-end-history";
import { budgetRouter } from "@/server/routers/budget";
import { settingsRouter } from "@/server/routers/settings";

/** A mutation whose first write is committed before it throws. */
const partWayRouter = createTRPCRouter({
  save: adminProcedure.mutation(async ({ ctx }) => {
    await ctx.db.insert(appSchema.netWorthAnnual).values({
      yearEndDate: "2017-12-31",
      portfolioTotal: "1000",
      cash: "0",
      houseValue: "0",
      otherAssets: "0",
      mortgageBalance: "0",
      otherLiabilities: "0",
      portfolioByTaxLocation: { retirement: {}, portfolio: {} },
    });
    throw new Error("part-way");
  }),
});

const createTestCaller = createTestCallerFor({
  budget: budgetRouter,
  settings: settingsRouter,
  partWay: partWayRouter,
});

describe("a mutation is a data write", () => {
  it("a successful mutation invalidates the year-end history cache", async () => {
    const { caller, db, rawDb, cleanup } = await createTestCaller(adminSession);
    try {
      const has2019 = async () =>
        (await buildYearEndHistory(rawDb, new Date())).some(
          (r) => r.year === 2019,
        );
      expect(await has2019()).toBe(false);

      db.insert(schema.netWorthAnnual)
        .values({
          yearEndDate: "2019-12-31",
          portfolioTotal: "1000",
          cash: "0",
          houseValue: "0",
          otherAssets: "0",
          mortgageBalance: "0",
          otherLiabilities: "0",
          portfolioByTaxLocation: { retirement: {}, portfolio: {} },
        })
        .run();
      expect(await has2019()).toBe(false); // still cached

      // Any mutation — this one doesn't clear the cache itself.
      await caller.budget.createProfile({ name: "Unrelated" });
      expect(await has2019()).toBe(true);
    } finally {
      cleanup();
    }
  });

  it("a mutation that fails after writing invalidates it too", async () => {
    const { caller, rawDb, cleanup } = await createTestCaller(adminSession);
    try {
      const has2017 = async () =>
        (await buildYearEndHistory(rawDb, new Date())).some(
          (r) => r.year === 2017,
        );
      expect(await has2017()).toBe(false);
      await expect(caller.partWay.save()).rejects.toThrow("part-way");
      expect(await has2017()).toBe(true);
    } finally {
      cleanup();
    }
  });

  it("a query does not invalidate it", async () => {
    const { caller, db, rawDb, cleanup } = await createTestCaller(adminSession);
    try {
      await buildYearEndHistory(rawDb, new Date());
      db.insert(schema.netWorthAnnual)
        .values({
          yearEndDate: "2018-12-31",
          portfolioTotal: "1000",
          cash: "0",
          houseValue: "0",
          otherAssets: "0",
          mortgageBalance: "0",
          otherLiabilities: "0",
          portfolioByTaxLocation: { retirement: {}, portfolio: {} },
        })
        .run();
      await caller.settings.appSettings.list();
      const rows = await buildYearEndHistory(rawDb, new Date());
      expect(rows.some((r) => r.year === 2018)).toBe(false);
    } finally {
      cleanup();
    }
  });
});
