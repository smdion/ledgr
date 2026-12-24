/**
 * Every page whose total leaves out a job with no salary entered names the job, as Paycheck does:
 * the Dashboard's Household Income card, Budget, Savings, Taxes and Net Worth. Expenses needs a
 * budget app, so its case is in expenses-content-smoke.test.tsx. Invented person and job.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import * as schema from "@/lib/db/schema-sqlite";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { seededPage } from "../baseline/screen-mount";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const NOTE =
  /The job at Quiet Co has no salary in the Salary Profile ".+", so its pay counts as \$0 here\. Add its salary in Profiles → Salary\./;

const surfaces = {
  "the Dashboard's Household Income card": seededPage(
    "e2e-b",
    async () =>
      (await import("@/components/dashboard/household-income-card"))
        .HouseholdIncomeCard,
  ),
  Budget: seededPage(
    "e2e-b",
    async () =>
      (await import("@/app/(dashboard)/budget/budget-content")).BudgetContent,
  ),
  Savings: seededPage(
    "e2e-b",
    async () =>
      (await import("@/app/(dashboard)/savings/savings-content"))
        .SavingsContent,
  ),
  Taxes: seededPage(
    "e2e-b",
    async () =>
      (await import("@/app/(dashboard)/taxes/taxes-content")).TaxesContent,
  ),
  "Net Worth": seededPage(
    "e2e-b",
    async () =>
      (await import("@/app/(dashboard)/networth/networth-content"))
        .NetWorthContent,
  ),
};

describe.each(Object.entries(surfaces))("%s", (_, page) => {
  it("names a job with no salary entered, and no job while each has one", async () => {
    await page.mount();
    expect(screen.queryByText(NOTE)).toBeNull();

    const { db } = page.household();
    const person = db
      .insert(schema.people)
      .values({
        name: "Robin",
        dateOfBirth: "1990-01-01",
        isPrimaryUser: false,
      })
      .returning({ id: schema.people.id })
      .get();
    db.insert(schema.jobs)
      .values({
        personId: person.id,
        employerName: "Quiet Co",
        startDate: "2020-01-01",
      })
      .run();
    clearSharedBuilds();
    page.fresh();
    await page.mount();
    expect(screen.getAllByText(NOTE).length).toBeGreaterThan(0);
  });
});
