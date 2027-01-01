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
import { NO_SALARY_PROFILE_NOTE } from "@/lib/config/pay-refusals";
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

/** The household keeps its jobs and salaries, and no Salary Profile is active. */
async function withNoSalaryProfile(page: ReturnType<typeof seededPage>) {
  await page.household().caller.salaryProfile.setActive({ id: null });
  clearSharedBuilds();
  page.fresh();
}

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

  it("with no Salary Profile active, says to make one active, and names no job", async () => {
    await withNoSalaryProfile(page);
    await page.mount();
    // A page's notes run on in one callout.
    expect(
      document.body.textContent.split(NO_SALARY_PROFILE_NOTE),
    ).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(
      /Add its salary in|give its job a salary|add the job's salary/,
    );
  });
});

describe("with no Salary Profile active, a page with nothing to show says so and links to them", () => {
  const LINK = "Make one active on Profiles → Salary →";
  const Paycheck = seededPage(
    "e2e-b",
    async () =>
      (await import("@/app/(dashboard)/paycheck/paycheck-content"))
        .PaycheckContent,
  );

  it.each([
    [
      "Paycheck",
      Paycheck,
      /^No Salary Profile is active, so there is no paycheck to show\.$/,
    ],
    [
      "Taxes",
      surfaces.Taxes,
      /^No Salary Profile is active, so there's no tax for this year to show\. The filing status still sets the retirement projection's brackets\./,
    ],
  ])("%s", async (_, page, text) => {
    await withNoSalaryProfile(page);
    await page.mount();
    expect(screen.getByText(text)).toBeVisible();
    expect(screen.getByRole("link", { name: LINK })).toHaveAttribute(
      "href",
      "/profiles?tab=salary",
    );
    expect(screen.queryByText(/Add a job on the Historical page/)).toBeNull();
  });
});
