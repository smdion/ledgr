/**
 * An account whose type and saved balance's type differ, one of them keeping a cost basis: Tax
 * Buckets and the projection both name it. Invented household only.
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import {
  loadTaxBuckets,
  taxBucketView,
} from "@/server/services/tax/tax-bucket-breakdown";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { startingAccounts } from "@/server/services/projection/engine-payload/accounts";
import {
  adminSession,
  createTestCallerFor,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";
import { readingsRouter } from "@/server/routers/projection/readings";

const createTestCaller = createTestCallerFor({ projection: readingsRouter });
const AS_OF = new Date("2026-03-01T12:00:00");
const DIFFERS = "but its balance is saved as";

/** Both pages' notes that an account's type and its saved balance's differ. */
async function mismatchNotes(
  account: string,
  balance: { accountType: string; taxType: "afterTax" | "preTax" },
  parentCategory = "Retirement",
) {
  const { db, rawDb, cleanup } = await createTestCaller(adminSession);
  try {
    const personId = await seedPerson(db, "Alex", "1980-04-02");
    const id = seedPerformanceAccount(db, {
      institution: "Schwab",
      accountType: account,
      parentCategory,
      costBasis: "50000",
      ownerPersonId: personId,
    });
    const snapshotId = seedSnapshot(db, "2026-01-03", [
      {
        performanceAccountId: id,
        institution: "Schwab",
        amount: "80000",
        ownerPersonId: personId,
        ...balance,
      },
    ]);
    if (parentCategory !== "Retirement")
      db.update(sqliteSchema.portfolioAccounts)
        .set({ parentCategory })
        .where(eq(sqliteSchema.portfolioAccounts.snapshotId, snapshotId))
        .run();

    const readFields = {
      rmdExcessTargetPerformanceAccountId: null,
      filingStatus: null,
      taxMultiplier: null,
    };
    // eslint-disable-next-line no-restricted-syntax -- a settings row that sets only what startingAccounts reads
    const settings = readFields as unknown as Parameters<
      typeof startingAccounts
    >[1]["settings"];
    const start = startingAccounts(await fetchRetirementData(rawDb), {
      settings,
      activeProfileId: null,
      opts: {},
      perPersonSettings: [],
      asOfDate: AS_OF,
    });
    const view = taxBucketView(await loadTaxBuckets(rawDb, AS_OF));
    const about = (notes: string[]) => notes.filter((n) => n.includes(DIFFERS));
    return {
      taxBuckets: about(view.basisNotes),
      projection: about(start.inputWarnings),
    };
  } finally {
    cleanup();
  }
}

describe("an account's type and its saved balance's type differ", () => {
  it("a Brokerage balance in an IRA: both pages say all of it is taxed as a gain", async () => {
    const note =
      "Alex IRA (Schwab) has the type IRA, but its balance is saved as Brokerage. Ledgr counts it as Brokerage with no cost basis, so everything drawn from it is taxed as a gain. If Brokerage is right, change the account's type to Brokerage on Portfolio → Account & Contribution Settings.";
    expect(
      await mismatchNotes("ira", {
        accountType: "brokerage",
        taxType: "afterTax",
      }),
    ).toEqual({ taxBuckets: [note], projection: [note] });
  });

  it("an IRA balance in a Brokerage: both pages say its cost basis isn't counted", async () => {
    const note =
      "Alex Brokerage (Schwab) has the type Brokerage, but its balance is saved as IRA. Ledgr counts it as IRA, so its cost basis isn't counted. If IRA is right, change the account's type to IRA on Portfolio → Account & Contribution Settings.";
    expect(
      await mismatchNotes("brokerage", {
        accountType: "ira",
        taxType: "preTax",
      }),
    ).toEqual({ taxBuckets: [note], projection: [note] });
  });

  it("Tax Buckets, which lists Retirement accounts only, doesn't name a Portfolio one", async () => {
    const notes = await mismatchNotes(
      "ira",
      { accountType: "brokerage", taxType: "afterTax" },
      "Portfolio",
    );
    expect(notes.taxBuckets).toEqual([]);
    expect(notes.projection).toHaveLength(1);
  });

  it("matching types get no note", async () => {
    expect(
      await mismatchNotes("brokerage", {
        accountType: "brokerage",
        taxType: "afterTax",
      }),
    ).toEqual({ taxBuckets: [], projection: [] });
  });
});
