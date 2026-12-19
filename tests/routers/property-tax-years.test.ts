/**
 * A year's property tax outlives the loan it was entered under (v0.11.4 F2):
 * entering a year again after a refinance replaces it, and deleting a loan
 * keeps it. Each expected failure has today's result pinned beside it.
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

/** 2024 entered as $4,000 under a loan, then as $4,200 under its refinance. */
async function refinancedYear() {
  const { caller, db, cleanup } = await createTestCaller(adminSession);
  try {
    const first = await caller.mortgage.mortgageLoans.create({
      ...loan,
      isActive: false,
      paidOffDate: "2024-06-01",
    });
    await caller.assets.upsertPropertyTax({
      loanId: first!.id,
      year: 2024,
      taxAmount: 4000,
    });
    const second = await caller.mortgage.mortgageLoans.create({
      ...loan,
      name: "Refinanced Loan",
      refinancedFromId: first!.id,
      firstPaymentDate: "2024-07-01",
    });
    await caller.assets.upsertPropertyTax({
      loanId: second!.id,
      year: 2024,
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

/** The years listed after the loan they were entered under is deleted. */
async function yearsAfterLoanDeleted() {
  const { caller, cleanup } = await createTestCaller(adminSession);
  try {
    const { id } = (await caller.mortgage.mortgageLoans.create(loan))!;
    await caller.assets.upsertPropertyTax({
      loanId: id,
      year: 2023,
      taxAmount: 3900,
    });
    await caller.mortgage.mortgageLoans.delete({ id });
    return (await caller.assets.listPropertyTaxes()).map((t) => [
      t.year,
      t.taxAmount,
    ]);
  } finally {
    cleanup();
  }
}

describe("a year's property tax after a refinance", () => {
  it.fails(
    "v0.11.4 F2: a year entered again under the new loan is listed and finalized once",
    async () => {
      expect(await refinancedYear()).toEqual({
        listed: [4200],
        finalized: [["2024-12-31", 4200]],
      });
    },
  );

  it("today, wrong until v0.11.4 F2: the year is listed twice and finalizing adds both", async () => {
    const { listed, finalized } = await refinancedYear();
    expect([...listed].sort()).toEqual([4000, 4200]);
    expect(finalized).toEqual([["2024-12-31", 8200]]);
  });
});

describe("a year's property tax after its loan is deleted", () => {
  it.fails("v0.11.4 F2: the year is still listed", async () => {
    expect(await yearsAfterLoanDeleted()).toEqual([[2023, 3900]]);
  });

  it("today, wrong until v0.11.4 F2: the year goes with the loan", async () => {
    expect(await yearsAfterLoanDeleted()).toEqual([]);
  });
});
