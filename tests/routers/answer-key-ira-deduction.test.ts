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

describe("answer key: a Traditional IRA contribution beside a 401(k) at work", () => {
  /** One earner putting 10% in a 401(k) and 7,500 in a Traditional IRA. */
  const saver = async (status: "Single" | "MFJ", salary: string) => {
    const tax = await yearTax(status, [
      {
        jobs: [{ salary }],
        accounts: [
          {
            accountType: "401k",
            value: "10",
            method: "percent_of_salary",
            job: 0,
            payroll: true,
          },
          OWN_IRA,
        ],
      },
      ...(status === "MFJ" ? [{}] : []),
    ]);
    return { deduction: tax.iraDeduction, federalTax: tax.federalTax };
  };

  // 80,000 − 8,000 = 72,000, under 81,000: all 7,500. 72,000 − 7,500 − 16,100 = 48,400;
  // 1,240 + 12% × 36,000 = 4,320: 5,560.
  it("tax/IRA-4 [TAX-33] Single on 80,000, below the range: 5,560", async () => {
    cents(await saver("Single", "80000"), {
      deduction: 7_500,
      federalTax: 5_560,
    });
  });

  // 95,000 − 9,500 = 85,500: 7,500 × 4,500 / 10,000 = 3,375 off; 4,125 rounds up to 4,130.
  // 85,500 − 4,130 − 16,100 = 65,270; 5,800 + 22% × 14,870 = 3,271.40: 9,071.40.
  it("tax/IRA-5 [TAX-33] Single on 95,000, inside the range: 9,071.40", async () => {
    cents(await saver("Single", "95000"), {
      deduction: 4_130,
      federalTax: 9_071.4,
    });
  });

  // 110,000 − 11,000 = 99,000, over 91,000: none. 82,900; 5,800 + 22% × 32,500 = 7,150: 12,950.
  it("tax/IRA-6 [TAX-33] Single on 110,000, above the range: 12,950", async () => {
    cents(await saver("Single", "110000"), {
      deduction: 0,
      federalTax: 12_950,
    });
  });

  // 155,000 − 15,500 = 139,500: 7,500 × 10,500 / 20,000 = 3,937.50 off; 3,562.50 rounds up to
  // 3,570. 139,500 − 3,570 − 32,200 = 103,730; 11,600 + 22% × 2,930 = 644.60: 12,244.60.
  it("tax/IRA-7 [TAX-33] a couple on 155,000, inside the range: 12,244.60", async () => {
    cents(await saver("MFJ", "155000"), {
      deduction: 3_570,
      federalTax: 12_244.6,
    });
  });
});

describe("the IRA deduction and a plan at a job that ended this year", () => {
  it("counts the ended job's 401(k): covered, and over the range, so nothing is deducted", async () => {
    const jobs = [{ salary: "60000", end: "2026-04-30" }, { salary: "120000" }];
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
