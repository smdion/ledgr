/**
 * Stock-plan (ESPP) shares held today: Tax Buckets and the projection both start them at their
 * market value at purchase (IRC § 423: the discount is pay, not gain). Invented household only.
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { loadTaxBuckets } from "@/server/services/tax/tax-bucket-breakdown";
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

/** One Retirement brokerage (Tax Buckets lists those only) held today at $12,000 that cost $8,500, with the given years on record. */
async function basisOfHeldShares(
  subType: string | null,
  years: { year: number; bought: string; employer: string }[],
) {
  const { db, rawDb, cleanup } = await createTestCaller(adminSession);
  try {
    const personId = await seedPerson(db, "Sam", "1980-04-02");
    const id = seedPerformanceAccount(db, {
      institution: "Schwab",
      accountType: "brokerage",
      subType,
      parentCategory: "Retirement",
      costBasis: "8500",
      ownerPersonId: personId,
    });
    for (const { year, bought, employer } of years)
      db.insert(sqliteSchema.accountPerformance)
        .values({
          year,
          institution: "Schwab",
          accountLabel: "Stock plan",
          ownerPersonId: personId,
          beginningBalance: "0",
          totalContributions: bought,
          employerContributions: employer,
          yearlyGainLoss: "0",
          endingBalance: bought,
          parentCategory: "Retirement",
          performanceAccountId: id,
        })
        .run();
    seedSnapshot(db, "2026-01-03", [
      {
        performanceAccountId: id,
        institution: "Schwab",
        amount: "12000",
        taxType: "afterTax",
        accountType: "brokerage",
        ownerPersonId: personId,
      },
    ]);

    const { analysis } = await loadTaxBuckets(rawDb, AS_OF);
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
    return {
      taxBuckets: analysis.map((a) => a.costBasis),
      projection: start.individualAccounts.map((a) => a.startingBasis),
    };
  } finally {
    cleanup();
  }
}

// Two years on record: $17,000 of shares, $2,550 of it the discount, $14,450 paid.
const PURCHASES = [
  { year: 2024, bought: "7000", employer: "1050" },
  { year: 2025, bought: "10000", employer: "1500" },
];

describe("stock-plan shares held today", () => {
  it("start at market value at purchase: 8,500 × 17,000 ÷ 14,450 = 10,000", async () => {
    expect(await basisOfHeldShares("ESPP", PURCHASES)).toEqual({
      taxBuckets: [10_000],
      projection: [10_000],
    });
  });

  it("start at the price paid with no purchases on record", async () => {
    expect(await basisOfHeldShares("ESPP", [])).toEqual({
      taxBuckets: [8500],
      projection: [8500],
    });
  });

  it("leaves a plain brokerage's cost basis alone", async () => {
    expect(await basisOfHeldShares(null, PURCHASES)).toEqual({
      taxBuckets: [8500],
      projection: [8500],
    });
  });
});
