/**
 * A year has one property tax entry, whatever its loans: after a refinance
 * the year is edited, not entered twice, and deleting a loan keeps it.
 */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { assetsRouter } from "@/server/routers/assets";
import { mortgageRouter } from "@/server/routers/mortgage";
import { performanceRouter } from "@/server/routers/performance";
import {
  adminSession,
  createTestCallerFor,
  seedPerformanceAccount,
} from "./setup";

const createTestCaller = createTestCallerFor({
  assets: assetsRouter,
  mortgage: mortgageRouter,
  performance: performanceRouter,
});

const loan = {
  name: "First Loan",
  isActive: true,
  principalAndInterest: "1850.25",
  interestRate: "0.065",
  termYears: 30,
  originalLoanAmount: "280000",
  firstPaymentDate: "2022-09-01",
  propertyValuePurchase: "350000",
};

/** 2024 entered as $4,000 under a loan, then edited to $4,200 after its refinance. */
async function refinancedYear() {
  const { caller, db, cleanup } = await createTestCaller(adminSession);
  try {
    const first = await caller.mortgage.mortgageLoans.create({
      ...loan,
      isActive: false,
      paidOffDate: "2024-06-01",
    });
    await caller.assets.upsertPropertyTax({ year: 2024, taxAmount: 4000 });
    await caller.mortgage.mortgageLoans.create({
      ...loan,
      name: "Refinanced Loan",
      refinancedFromId: first!.id,
      firstPaymentDate: "2024-07-01",
    });
    await caller.assets.upsertPropertyTax({
      year: 2024,
      replace: true,
      taxAmount: 4200,
    });
    const listed = (await caller.assets.listPropertyTaxes()).map(
      (t) => t.taxAmount,
    );

    db.insert(schema.accountPerformance)
      .values({
        year: 2024,
        performanceAccountId: seedPerformanceAccount(db),
        institution: "Example Brokerage",
        accountLabel: "401k",
        beginningBalance: "1000",
        totalContributions: "500",
        yearlyGainLoss: "100",
        endingBalance: "1600",
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .run();
    await caller.performance.finalizeYear({ year: 2024 });
    const finalized = db
      .select()
      .from(schema.netWorthAnnual)
      .all()
      .map((r) => [r.yearEndDate, Number(r.propertyTaxes)]);
    return { listed, finalized };
  } finally {
    cleanup();
  }
}

/** The years listed after the household's loan is deleted. */
async function yearsAfterLoanDeleted() {
  const { caller, cleanup } = await createTestCaller(adminSession);
  try {
    const { id } = (await caller.mortgage.mortgageLoans.create(loan))!;
    await caller.assets.upsertPropertyTax({ year: 2023, taxAmount: 3900 });
    await caller.mortgage.mortgageLoans.delete({ id });
    return (await caller.assets.listPropertyTaxes()).map((t) => [
      t.year,
      t.taxAmount,
    ]);
  } finally {
    cleanup();
  }
}

describe("a year's property tax", () => {
  it("is listed and finalized once after a refinance", async () => {
    expect(await refinancedYear()).toEqual({
      listed: [4200],
      finalized: [["2024-12-31", 4200]],
    });
  });

  it("is still listed after the loan is deleted", async () => {
    expect(await yearsAfterLoanDeleted()).toEqual([[2023, 3900]]);
  });
});
