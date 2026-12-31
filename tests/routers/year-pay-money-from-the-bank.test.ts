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
import { contributionRouter } from "@/server/routers/contribution";
import { paycheckRouter } from "@/server/routers/paycheck";
import { performanceRouter } from "@/server/routers/performance";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  paycheck: paycheckRouter,
  performance: performanceRouter,
});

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

/** Her household, with `recorded` of her own money in the account by `day`, at noon that day.
 *  `firstJob`: she did the same at another job until June 30, and that contribution is still on,
 *  or switched off since. `yearly`: she saves it as one amount a year, not `perCheck`. */
async function householdWith(
  type: keyof typeof PAYROLL,
  recorded: number,
  firstJob?: "on" | "off",
  perCheck = "100",
  { day = "2026-11-01", yearly }: { day?: string; yearly?: string } = {},
) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${day}T12:00:00`) });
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
      figuresThrough: day,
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
            contributionValue: yearly ?? perCheck,
            contributionMethod: yearly ? "fixed_annual" : "fixed_per_period",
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
  return t;
}

/** Her 2026 on Paycheck and Contributions, read now. */
async function year2026({
  caller,
}: Pick<Awaited<ReturnType<typeof householdWith>>, "caller">) {
  const picked = { taxYearOverride: 2026 };
  const { householdIncome, householdTax } =
    await caller.paycheck.computeSummary(picked);
  const { people } = await caller.contribution.computeSummary(picked);
  return {
    ...householdIncome!,
    iraDeduction: householdTax!.iraDeduction,
    /** Contributions' Year-end for the account. */
    yearEnd: people[0]!.accountTypes[0]!.views.blended.employeeContrib,
  };
}

const yearWith = async (...household: Parameters<typeof householdWith>) =>
  year2026(await householdWith(...household));

const zone = process.env.TZ;
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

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

  /** $5,000 of her $6,000 a year is recorded by November 1. */
  const yearlyAmount = () =>
    householdWith("401k", 5_000, undefined, "0", { yearly: "6000" });

  it.each([
    ["UTC", "2026-12-30T18:00Z", "2026-12-31T18:00Z", "2027-01-01T00:30Z"],
    // In Chicago 03:00 UTC is still the evening before.
    [
      "America/Chicago",
      "2026-12-31T03:00Z",
      "2027-01-01T03:00Z",
      "2027-01-01T06:30Z",
    ],
  ])(
    "a yearly amount in %s: what isn't in yet is still to come through December 31, and not once the year has ended",
    async (tz, december30, december31, january1) => {
      process.env.TZ = tz;
      const household = await yearlyAmount();
      const planned = { federalWages: 114_000, yearEnd: 6_000 };
      expect(await year2026(household)).toMatchObject(planned);
      for (const now of [december30, december31]) {
        vi.setSystemTime(new Date(now));
        expect(await year2026(household)).toMatchObject(planned);
      }
      vi.setSystemTime(new Date(january1));
      expect(await year2026(household)).toMatchObject({
        federalWages: 115_000,
        yearEnd: 5_000,
      });
    },
  );

  it("a yearly amount: closing on December 30 keeps the plan's take-home, and from December 31 on the recorded money's", async () => {
    const closedOn = async (now: string) => {
      const { caller, db } = await yearlyAmount();
      vi.setSystemTime(new Date(now));
      await caller.performance.finalizeYear({ year: 2026 });
      const { takeHome } = db
        .select()
        .from(sqliteSchema.yearCloseRecords)
        .get()!.record!;
      return "regular" in takeHome ? takeHome.regular : null;
    };
    const december30 = await closedOn("2026-12-30T12:00");
    const december31 = await closedOn("2026-12-31T12:00");
    // $1,000 less went in before tax, so she keeps it less 22% withheld: $780.
    expect(december31).toBeCloseTo(december30! + 780, 0);
    expect(await closedOn("2027-01-01T12:00")).toBe(december31);
    expect(await closedOn("2027-01-05T12:00")).toBe(december31);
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
