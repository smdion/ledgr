/** A person's year in the header's three views, from what is typed to the figures the Dashboard,
 *  Paycheck and What-If show. Worked by hand from the 2026 Single figures: a $16,100 standard
 *  deduction (Rev. Proc. 2025-32), 10% to $12,400, 12% to $50,400, 22% to $105,700, and FICA at
 *  7.65%. November 1, 2026: 21 of 24 semimonthly checks are paid. */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as s from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import { householdWithheldSoFar } from "@/lib/pure/paycheck/year-schedule";
import { paycheckRouter } from "@/server/routers/paycheck";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";

const createTestCaller = createTestCallerFor({ paycheck: paycheckRouter });
type T = Awaited<ReturnType<typeof createTestCaller>>;
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups.splice(0)) c();
  vi.useRealTimers();
});

const setting = (t: T, key: string, value: unknown) =>
  t.db
    .insert(s.appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: s.appSettings.key, set: { value } })
    .run();

/** The accounts' active percents of pay, by row id. */
const activate = (t: T, percents: [number, string][]) =>
  setting(
    t,
    SK_ACTIVE_CONTRIB_PROFILE_ID,
    seedContributionProfile(t.db, {
      contributionActiveFields: {
        contributionAccounts: Object.fromEntries(
          percents.map(([id, contributionValue]) => [
            String(id),
            { contributionValue, contributionMethod: "percent_of_salary" },
          ]),
        ),
      },
    } as never),
  );

async function openSingle() {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 1, 12) });
  const t = await createTestCaller();
  cleanups.push(t.cleanup);
  setting(t, "tax_filing_status", "Single");
  return t;
}

const summaryOf = async (t: T) => {
  const summary = await t.caller.paycheck.computeSummary();
  return { summary, years: summary.people[0]!.years! };
};

describe("Cara: $120,000, her 401(k) raised from 5% to 20% on November 1", () => {
  async function cara() {
    const t = await openSingle();
    const personId = await seedPerson(t.db, "Cara", "1989-05-05");
    const jobId = seedJob(t.db, personId, {
      annualSalary: "120000",
      payPeriod: "semimonthly",
      w4FilingStatus: "Single",
    });
    const account = {
      institution: "Example Bank",
      accountLabel: "Cara 401k",
      ownerPersonId: personId,
    };
    const performanceAccountId = seedPerformanceAccount(t.db, {
      ...account,
      accountType: "401k",
    });
    // 21 checks at 5% of $5,000.
    t.db
      .insert(s.accountPerformance)
      .values({
        ...account,
        year: 2026,
        beginningBalance: "0",
        totalContributions: "5250.00",
        figuresThrough: "2026-11-01",
        yearlyGainLoss: "0",
        endingBalance: "5250.00",
        parentCategory: "Retirement",
        performanceAccountId,
      })
      .run();
    const id = seedContributionAccount(t.db, {
      personId,
      jobId,
      performanceAccountId,
      accountType: "401k",
    });
    activate(t, [[id, "20"]]);
    return summaryOf(t);
  }

  it("Projected: 20% on all 24 checks", async () => {
    const { summary, years } = await cara();
    // $5,000 - $1,000 - $512.08 federal - $382.50 FICA = $3,105.42 a check.
    expect(years.projected).toMatchObject({
      gross: 120_000,
      preTax: 24_000,
      net: 74_530.08,
      checks: [{ salary: 120_000, count: 24 }],
    });
    // Taxable $79,900: $1,240 + $4,560 + 22% of $29,500.
    expect(summary.projectedTax!.federalTax).toBeCloseTo(12_290, 2);
    expect(
      summary.projectedTax!.ficaSS + summary.projectedTax!.ficaMedicare,
    ).toBeCloseTo(9_180, 2);
    expect(summary.householdIncomeViews!.projected.net).toBe(74_530.08);
  });

  it("Year-end: the $5,250 in, and three checks at 20%", async () => {
    const { summary, years } = await cara();
    expect(years.blended).toMatchObject({ preTax: 8_250, net: 86_814.96 });
    // Taxable $95,650: $1,240 + $4,560 + 22% of $45,250.
    expect(summary.householdTax!.federalTax).toBeCloseTo(15_755, 2);
  });

  it("Year to date: what 21 checks at 5% paid and withheld", async () => {
    const { summary, years } = await cara();
    // $5,000 - $250 - $677.08 federal - $382.50 FICA = $3,690.42 a check.
    expect(years.ytd).toMatchObject({
      gross: 105_000,
      preTax: 5_250,
      federal: 14_218.68,
      fica: 8_032.5,
      net: 77_498.82,
      checks: [{ salary: 120_000, count: 21 }],
    });
    expect(householdWithheldSoFar(summary.people)).toEqual({
      federal: 14_218.68,
      fica: 8_032.5,
    });
  });
});

describe("Sam: an $80,000 job to June 30, a $100,000 one from July 1, 10% into each 401(k)", () => {
  async function sam() {
    const t = await openSingle();
    const personId = await seedPerson(t.db, "Sam", "1989-05-05");
    const at = (
      employerName: string,
      annualSalary: string,
      dates: { startDate: string; endDate?: string },
    ) => {
      const jobId = seedJob(t.db, personId, {
        employerName,
        annualSalary,
        payPeriod: "semimonthly",
        w4FilingStatus: "Single",
        ...dates,
      });
      return seedContributionAccount(t.db, {
        personId,
        jobId,
        accountType: "401k",
      });
    };
    const first = at("First Co", "80000", {
      startDate: "2020-01-01",
      endDate: "2026-06-30",
    });
    const second = at("Second Co", "100000", { startDate: "2026-07-01" });
    activate(t, [
      [first, "10"],
      [second, "10"],
    ]);
    return summaryOf(t);
  }

  it("Projected: the current job's pay, and the tax on that pay", async () => {
    const { summary, years } = await sam();
    // 12 checks of $4,166.67 - $416.67 - $457.08 - $318.75 = $2,974.17.
    expect(years.projected).toMatchObject({
      gross: 50_000.04,
      preTax: 5_000.04,
      net: 35_690.04,
      checks: [{ salary: 100_000, count: 12 }],
    });
    // Taxable $28,900: $1,240 + 12% of $16,500.
    expect(summary.projectedTax!.federalTax).toBeCloseTo(3_220, 0);
    expect(
      summary.projectedTax!.ficaSS + summary.projectedTax!.ficaMedicare,
    ).toBeCloseTo(3_825, 0);
  });

  it("Year-end: both jobs' checks, and the year's real tax", async () => {
    const { summary, years } = await sam();
    // The first job: 12 checks of $3,333.33 - $333.33 - $292.08 - $255.00 = $2,452.92.
    expect(years.blended).toMatchObject({
      gross: 90_000,
      preTax: 9_000,
      federal: 8_989.92,
      fica: 6_885,
      net: 65_125.08,
      checks: [
        { salary: 100_000, count: 12 },
        { salary: 80_000, count: 12 },
      ],
    });
    // Taxable $64,900: $1,240 + $4,560 + 22% of $14,500.
    expect(summary.householdTax!.federalTax).toBeCloseTo(8_990, 0);
  });

  it("Year to date: 12 checks of the first job and 9 of the second", async () => {
    const { summary, years } = await sam();
    expect(years.ytd).toMatchObject({ gross: 77_499.99, net: 56_202.57 });
    const withheld = householdWithheldSoFar(summary.people);
    expect(withheld.federal + withheld.fica).toBeCloseTo(13_547.43, 2);
  });
});

it("someone between jobs has no Projected tax, and the real year's stays", async () => {
  const t = await openSingle();
  const personId = await seedPerson(t.db, "Lee", "1989-05-05");
  seedJob(t.db, personId, {
    annualSalary: "80000",
    payPeriod: "semimonthly",
    w4FilingStatus: "Single",
    endDate: "2026-06-30",
  });
  const { summary, years } = await summaryOf(t);
  expect(summary.projectedTax).toBeNull();
  // $40,000 less $16,100: $1,240 + 12% of $11,500.
  expect(summary.householdTax!.federalTax).toBeCloseTo(2_620, 0);
  expect(years.projected.net).toBe(0);
  expect(years.blended.gross).toBeCloseTo(40_000, 0);
});
