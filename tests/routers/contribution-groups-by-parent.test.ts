/**
 * A contribution group holds one parent category's money: brokerage rows that
 * share a label under Retirement and Portfolio are two groups, each totalled
 * under its own parent.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";
import { contributionRouter } from "@/server/routers/contribution";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

type Caller = Awaited<ReturnType<typeof createTestCaller>>;
type Account = Parameters<typeof seedContributionAccount>[1];
let households = 0;

/** A person with a $120,000 job and the given accounts, each at `percent` of pay. */
async function household(
  t: Caller,
  accounts: (Account & { percent: number })[],
) {
  const name = `Two Parents ${++households}`;
  const personId = await seedPerson(t.db, name, "1990-01-01");
  const jobId = seedJob(t.db, personId, { annualSalary: "120000" });
  const entries: Record<string, Record<string, string>> = {};
  for (const { percent, ...account } of accounts) {
    const id = seedContributionAccount(t.db, { personId, jobId, ...account });
    entries[String(id)] = {
      contributionValue: String(percent),
      contributionMethod: "percent_of_salary",
    };
  }
  const contributionProfileId = seedContributionProfile(t.db, {
    name,
    contributionActiveFields: { contributionAccounts: entries },
  });
  const summary = await t.caller.contribution.computeSummary({
    contributionProfileId,
  });
  const person = summary.people.find((p) => p.person.id === personId)!;
  const group = (label: string, parentCategory: string) =>
    person.accountTypes.find(
      (a) => a.accountType === label && a.parentCategory === parentCategory,
    );
  return { person, group };
}

describe("contribution groups by parent category", () => {
  let t: Caller;
  beforeAll(async () => {
    t = await createTestCaller();
  });
  afterAll(() => t.cleanup());

  it("a brokerage label under both parents is two groups, each under its own parent", async () => {
    const { person, group } = await household(t, [
      {
        accountType: "brokerage",
        parentCategory: "Retirement",
        taxTreatment: "after_tax",
        label: "Kids",
        percent: 2,
      },
      {
        accountType: "brokerage",
        parentCategory: "Portfolio",
        taxTreatment: "after_tax",
        label: "Kids",
        percent: 3,
      },
    ]);
    expect(group("Kids Brokerage", "Retirement")!.employeeContrib).toBe(2400);
    expect(group("Kids Brokerage", "Portfolio")!.employeeContrib).toBe(3600);
    const totals = person.totals.views.projected;
    expect(totals.retirementWithoutMatch).toBe(2400);
    expect(totals.portfolioWithoutMatch).toBe(3600);
  });

  it("two linked accounts whose names strip to one name stay apart by parent", async () => {
    const linked = (institution: string, parentCategory: string) =>
      seedPerformanceAccount(t.db, {
        institution,
        accountType: "brokerage",
        parentCategory,
        displayName: `Long Term Brokerage (${institution})`,
      });
    const { person, group } = await household(t, [
      {
        accountType: "brokerage",
        parentCategory: "Retirement",
        taxTreatment: "after_tax",
        performanceAccountId: linked("Vanguard", "Retirement"),
        percent: 5,
      },
      {
        accountType: "brokerage",
        parentCategory: "Portfolio",
        taxTreatment: "after_tax",
        performanceAccountId: linked("Fidelity", "Portfolio"),
        percent: 10,
      },
    ]);
    // Names that would collide without the institution keep it.
    expect(
      group("Long Term Brokerage (Vanguard)", "Retirement")!.employeeContrib,
    ).toBe(6000);
    expect(
      group("Long Term Brokerage (Fidelity)", "Portfolio")!.employeeContrib,
    ).toBe(12000);
    const totals = person.totals.views.projected;
    expect(totals.retirementWithoutMatch).toBe(6000);
    expect(totals.portfolioWithoutMatch).toBe(12000);
  });

  it("two linked accounts whose names strip to one name under one parent are two groups, told apart by institution", async () => {
    const linked = (institution: string) =>
      seedPerformanceAccount(t.db, {
        institution,
        accountType: "brokerage",
        parentCategory: "Portfolio",
        displayName: `Long Term Brokerage (${institution})`,
      });
    const { person } = await household(t, [
      {
        accountType: "brokerage",
        parentCategory: "Portfolio",
        taxTreatment: "after_tax",
        performanceAccountId: linked("Acme Invest"),
        percent: 5,
      },
      {
        accountType: "brokerage",
        parentCategory: "Portfolio",
        taxTreatment: "after_tax",
        performanceAccountId: linked("Birch Invest"),
        percent: 10,
      },
    ]);
    const groups = person.accountTypes.filter((a) =>
      a.accountType.startsWith("Long Term Brokerage"),
    );
    expect(
      groups.map((g) => [g.accountType, g.employeeContrib]).sort(),
    ).toEqual([
      ["Long Term Brokerage (Acme Invest)", 6000],
      ["Long Term Brokerage (Birch Invest)", 12000],
    ]);
    expect(person.totals.views.projected.portfolioWithoutMatch).toBe(18000);
  });
});
