import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "@/lib/db/schema-sqlite";
import {
  seedFirstProfileWithRaise,
  seedStandardDataset,
} from "../routers/setup";

/** The household a projection test runs: its filing status and size, and
 *  the raise rate on each person's row (null: none stored). */
export type ProjectionHousehold = {
  filingStatus: (typeof schema.retirementSettings.$inferInsert)["filingStatus"];
  householdSize: number;
  salaryAnnualIncrease: string | null;
};

const MARRIED_NO_RAISE: ProjectionHousehold = {
  filingStatus: "MFJ",
  householdSize: 2,
  salaryAnnualIncrease: "0",
};

/**
 * The standard dataset plus what a projection run needs: retirement
 * settings, the first Retirement profile (retire at 65, plan to 90, Social
 * Security of 2,500 a month at 67), a return-rate table and a 401(k) on the
 * person's performance account.
 */
export function seedFullProjectionData(
  db: BetterSQLite3Database<typeof schema>,
  household: ProjectionHousehold = MARRIED_NO_RAISE,
) {
  const { personId, jobId, perfAcctId, snapId } = seedStandardDataset(db);

  db.insert(schema.retirementSettings)
    .values({
      personId,
      returnAfterRetirement: "0.05",
      annualInflation: "0.03",
      spendingRaise: "0.025",
      taxMultiplier: "1.0",
      grossUpForTaxes: true,
      withdrawalStrategy: "fixed",
      gkSkipInflationAfterLoss: true,
      enableRothConversions: false,
      enableIrmaaAwareness: false,
      enableAcaAwareness: false,
      householdSize: household.householdSize,
      filingStatus: household.filingStatus,
    })
    .run();
  seedFirstProfileWithRaise(db, household.salaryAnnualIncrease, {
    retirementAge: 65,
    endAge: 90,
    socialSecurityMonthly: "2500",
    ssStartAge: 67,
  });

  db.insert(schema.returnRateTable)
    .values({ age: 35, rateOfReturn: "0.07" })
    .run();
  db.insert(schema.returnRateTable)
    .values({ age: 65, rateOfReturn: "0.05" })
    .run();

  db.insert(schema.contributionAccounts)
    .values({
      accountType: "401k",
      taxTreatment: "pre_tax",
      employerMatchType: "none",
      isActive: true,
      personId,
      performanceAccountId: perfAcctId,
      parentCategory: "Retirement",
    })
    .run();

  return { personId, jobId, perfAcctId, snapId };
}
