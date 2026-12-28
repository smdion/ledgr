/**
 * Answer key, the Taxes page's Traditional IRA deduction (IRC 219; Schedule 1 line 20): the
 * household's accounts in, `paycheck.computeSummary`'s tax out. Worked by hand from the 2026
 * tables (Rev. Proc. 2025-32: basic deduction 16,100 Single, 32,200 MFJ; 10% to 12,400 and
 * 24,800, then 12%). Invented households, the clock held in 2026.
 */
import "./setup-mocks";
import { describe, expect, it, vi } from "vitest";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerson,
} from "./setup";
import { cents } from "../fixtures/answer-key";
import { paycheckRouter } from "@/server/routers/paycheck";
import { settingsRouter } from "@/server/routers/settings";

const createTestCaller = createTestCallerFor({
  paycheck: paycheckRouter,
  settings: settingsRouter,
});

const NOW = new Date("2026-08-14T12:00:00");

type Account = {
  accountType: "401k" | "ira";
  /** Dollars a year, or a percent of pay. */
  value: string;
  method?: "fixed_annual" | "percent_of_salary";
  /** Which of the person's jobs it belongs to (absent: their own). */
  job?: number;
  payroll?: boolean;
};
type Person = {
  jobs?: { salary: string; end?: string }[];
  accounts?: Account[];
};

/** This year's return for `people`, filing `status`. */
async function yearTax(status: "Single" | "MFJ", people: Person[]) {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  const ctx = await createTestCaller();
  try {
    const values: Record<string, Record<string, unknown>> = {};
    for (const [i, person] of people.entries()) {
      const personId = await seedPerson(
        ctx.db,
        `Person ${i + 1}`,
        "1985-03-01",
      );
      const jobIds = (person.jobs ?? []).map((job, j) =>
        seedJob(ctx.db, personId, {
          employerName: `Example ${i + 1}-${j + 1}`,
          annualSalary: job.salary,
          payPeriod: "biweekly",
          payWeek: "even",
          startDate: "2020-01-01",
          endDate: job.end,
          w4FilingStatus: status,
        }),
      );
      for (const account of person.accounts ?? []) {
        const id = seedContributionAccount(ctx.db, {
          personId,
          jobId: account.job === undefined ? null : jobIds[account.job],
          accountType: account.accountType,
          isPayrollDeducted: account.payroll ?? false,
        });
        values[String(id)] = {
          contributionValue: account.value,
          contributionMethod: account.method ?? "fixed_annual",
        };
      }
    }
    const contributionProfileId = seedContributionProfile(ctx.db, {
      contributionActiveFields: {
        contributionAccounts: values,
        deductions: {},
      },
    });
    await ctx.caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value: status,
    });
    const s = await ctx.caller.paycheck.computeSummary({
      contributionProfileId,
      taxYearOverride: 2026,
    });
    return s.householdTax!;
  } finally {
    ctx.cleanup();
    vi.useRealTimers();
  }
}

const OWN_IRA: Account = { accountType: "ira", value: "7500" };

describe("answer key: a Traditional IRA contribution comes off this year's tax", () => {
  // 110,000 less 10% into a 401(k), 11,000: 99,000. The other spouse has no job and no plan;
  // 99,000 is under 242,000, so all 7,500 is deducted: AGI 91,500, less 32,200 = 59,300.
  // 10% × 24,800 = 2,480 + 12% × 34,500 = 4,140: 6,620 (7,520 with nothing deducted).
  it("tax/IRA-1 [TAX-33] a one-earner couple, the spouse's IRA: 6,620", async () => {
    const tax = await yearTax("MFJ", [
      {
        jobs: [{ salary: "110000" }],
        accounts: [
          {
            accountType: "401k",
            value: "10",
            method: "percent_of_salary",
            job: 0,
            payroll: true,
          },
        ],
      },
      { accounts: [OWN_IRA] },
    ]);
    cents(
      {
        deduction: tax.iraDeduction,
        agi: tax.wageAgi,
        federalTax: tax.federalTax,
        // The Roth IRA's income adds the deduction back (Worksheet 2-1 line 4).
        rothIncome: tax.agiBeforeIraDeduction,
      },
      {
        deduction: 7_500,
        agi: 91_500,
        federalTax: 6_620,
        rothIncome: 99_000,
      },
    );
  });

  // 60,000 − 7,500 − 16,100 = 36,400; 1,240 + 12% × 24,000 = 2,880: 4,120.
  it("tax/IRA-2 [TAX-33] Single on 60,000 with no plan at work: 4,120", async () => {
    const tax = await yearTax("Single", [
      { jobs: [{ salary: "60000" }], accounts: [OWN_IRA] },
    ]);
    cents(
      { deduction: tax.iraDeduction, federalTax: tax.federalTax },
      { deduction: 7_500, federalTax: 4_120 },
    );
  });

  // The same money through payroll already left the wages, so it comes off once.
  it("tax/IRA-3 [TAX-33] an IRA paid through payroll comes off once: 4,120", async () => {
    const tax = await yearTax("Single", [
      {
        jobs: [{ salary: "60000" }],
        accounts: [{ ...OWN_IRA, job: 0, payroll: true }],
      },
    ]);
    cents(
      { deduction: tax.iraDeduction, federalTax: tax.federalTax },
      { deduction: 0, federalTax: 4_120 },
    );
  });
});

describe("the IRA deduction and a plan at a job that ended this year", () => {
  it("counts the ended job's 401(k): covered, and no range in the tax data yet, so nothing is deducted", async () => {
    const jobs = [{ salary: "60000", end: "2026-04-30" }, { salary: "60000" }];
    const plan: Account = {
      accountType: "401k",
      value: "5",
      method: "percent_of_salary",
      job: 0,
      payroll: true,
    };
    const withPlan = await yearTax("Single", [
      { jobs, accounts: [plan, OWN_IRA] },
    ]);
    const without = await yearTax("Single", [{ jobs, accounts: [OWN_IRA] }]);
    expect([withPlan.iraDeduction, without.iraDeduction]).toEqual([0, 7_500]);
  });
});
