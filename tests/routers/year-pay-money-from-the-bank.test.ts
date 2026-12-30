/**
 * Only money a paycheck takes lowers take-home. Performance records everything that went into an
 * account, so an HSA's year can hold money its owner paid in from the bank beside the paychecks'.
 * That money comes off the tax return (IRC 62(a)(19) for an HSA, 219 for an IRA), never off a check
 * or its FICA wages.
 *
 * Cara, 37, is paid $120,000 twice a month, $5,000 a check, and $100 of each goes to her self-only
 * HSA. On November 1, 2026, 21 of 24 checks are paid: $2,100. All year: 24 × $100 = $2,400.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_TAX_FILING_STATUS,
} from "@/lib/constants/settings-keys";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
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

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers();
});

const PAYROLL = {
  "401k": { accountType: "401k" },
  hsa: {
    accountType: "hsa",
    taxTreatment: "hsa",
    hsaCoverageType: "self_only",
    isPayrollDeducted: true,
  },
  ira: { accountType: "ira", isPayrollDeducted: true },
} as const;

/** Her year on Paycheck, with `recorded` of her own money in the account by November 1.
 *  `firstJob`: she did the same at another job until June 30, and that contribution is still on,
 *  or switched off since. */
async function yearWith(
  type: keyof typeof PAYROLL,
  recorded: number,
  firstJob?: "on" | "off",
  perCheck = "100",
) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 1, 12) });
  const t = await createTestCaller();
  cleanups.push(t.cleanup);
  const personId = await seedPerson(t.db, "Cara", "1989-05-05");
  const jobWith = (dates: { startDate: string; endDate?: string }) =>
    seedJob(t.db, personId, {
      annualSalary: "120000",
      payPeriod: "semimonthly",
      w4FilingStatus: "Single",
      ...dates,
    });
  const account = {
    institution: "Example Bank",
    accountLabel: "Cara account",
    ownerPersonId: personId,
  };
  const { accountType } = PAYROLL[type];
  const performanceAccountId = seedPerformanceAccount(t.db, {
    ...account,
    accountType,
  });
  t.db
    .insert(sqliteSchema.accountPerformance)
    .values({
      ...account,
      year: 2026,
      beginningBalance: "0",
      totalContributions: recorded.toFixed(2),
      employerContributions: "0",
      figuresThrough: "2026-11-01",
      yearlyGainLoss: "0",
      endingBalance: recorded.toFixed(2),
      parentCategory: "Retirement",
      performanceAccountId,
    })
    .run();
  const contributionAt = (jobId: number, isActive = true) =>
    seedContributionAccount(t.db, {
      personId,
      jobId,
      performanceAccountId,
      isActive,
      ...PAYROLL[type],
    });
  const contributions = firstJob
    ? [
        contributionAt(
          jobWith({ startDate: "2020-01-01", endDate: "2026-06-30" }),
          firstJob === "on",
        ),
        contributionAt(jobWith({ startDate: "2026-07-01" })),
      ]
    : [contributionAt(jobWith({ startDate: "2020-01-01" }))];
  const profileId = seedContributionProfile(t.db, {
    contributionActiveFields: {
      contributionAccounts: Object.fromEntries(
        contributions.map((id) => [
          String(id),
          {
            contributionValue: perCheck,
            contributionMethod: "fixed_per_period",
          },
        ]),
      ),
    },
  });
  for (const [key, value] of [
    [SK_ACTIVE_CONTRIB_PROFILE_ID, profileId],
    [SK_TAX_FILING_STATUS, "Single"],
  ] as const)
    t.db
      .insert(sqliteSchema.appSettings)
      .values({ key, value })
      .onConflictDoUpdate({
        target: sqliteSchema.appSettings.key,
        set: { value },
      })
      .run();
  const { householdIncome, householdTax } =
    await t.caller.paycheck.computeSummary();
  return { ...householdIncome!, iraDeduction: householdTax!.iraDeduction };
}

describe("a year's pay with money paid into an account from the bank", () => {
  it("$1,500 paid into the HSA from the bank doesn't lower take-home", async () => {
    const paychecksOnly = await yearWith("hsa", 2_100);
    const withDeposit = await yearWith("hsa", 3_600);
    expect(withDeposit.netRegular).toBe(paychecksOnly.netRegular);
    // Wages leave out the checks' $2,400; the $1,500 is deducted on the return.
    expect(withDeposit).toMatchObject({
      federalWages: 117_600,
      ficaWages: 117_600,
      hsaOutsidePayroll: 1_500,
    });
    expect(paychecksOnly.hsaOutsidePayroll).toBe(0);
  });

  it("less in the HSA than planned is what the checks took", async () => {
    // $1,020 in and three checks of $100 to come: $55 a check over the year.
    expect(await yearWith("hsa", 1_020)).toMatchObject({
      federalWages: 118_680,
      ficaWages: 118_680,
      hsaOutsidePayroll: 0,
    });
  });

  it("what an earlier job's checks put in the same HSA isn't from the bank", async () => {
    // 12 checks at the first job and nine at the second: $2,100.
    expect(await yearWith("hsa", 2_100, "on")).toMatchObject({
      federalWages: 117_600,
      ficaWages: 117_600,
      hsaOutsidePayroll: 0,
    });
    expect((await yearWith("hsa", 3_600, "on")).hsaOutsidePayroll).toBe(1_500);
    // Switched off since: what the first job's checks took isn't known, so none is called the bank's.
    expect((await yearWith("hsa", 2_100, "off")).hsaOutsidePayroll).toBe(0);
  });

  it("an HSA filled early, then set to $0 a check, was filled by the checks", async () => {
    // $4,200 in, $175 a check over the year.
    expect(await yearWith("hsa", 4_200, undefined, "0")).toMatchObject({
      federalWages: 115_800,
      ficaWages: 115_800,
      hsaOutsidePayroll: 0,
    });
  });

  it("$1,500 paid into a payroll Traditional IRA from the bank is deducted on the return", async () => {
    expect(await yearWith("ira", 3_600)).toMatchObject({
      federalWages: 117_600,
      ficaWages: 120_000,
      hsaOutsidePayroll: 0,
      iraDeduction: 1_500,
    });
  });

  it("all of a 401(k)'s own money came from the checks", async () => {
    // $3,600 in and three checks of $100 to come.
    expect(await yearWith("401k", 3_600)).toMatchObject({
      federalWages: 116_100,
      ficaWages: 120_000,
      hsaOutsidePayroll: 0,
    });
  });
});
