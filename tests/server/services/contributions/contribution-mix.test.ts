/* eslint-disable no-restricted-syntax -- the test SQLite db stands in for the app Db type (Drizzle dialect cast) */
/**
 * loadContributionMix — what the paycheck setup sends to each tracked
 * account this year, used to split a deposit a feed reports as one amount.
 * It follows the contribution summary's rules: an account set to be taken
 * from bonus checks (fromBonus) counts what the bonus check takes; a
 * paycheck's worth is the regular paychecks' part. Fictional household.
 */
import "../../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import {
  seedPerson,
  seedJob,
  seedPerformanceAccount,
  seedContributionProfile,
} from "../../../routers/setup";
import { createTestCaller } from "../../../routers/setup-app";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { loadContributionMix } from "@/server/services/contributions/contribution-mix";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import type { Db } from "@/lib/db";

const TEN_PERCENT = {
  contributionValue: "10",
  contributionMethod: "percent_of_salary",
};

async function mixFor(
  fromBonus: boolean,
  asOf: Date,
  job: Parameters<typeof seedJob>[2] = {
    bonusPercent: "0.1",
    bonusMonth: 3,
    bonusDayOfMonth: 15,
  },
  contribution: Record<string, string> = TEN_PERCENT,
  row: Partial<typeof sqliteSchema.contributionAccounts.$inferInsert> = {},
  noPay = false,
) {
  const ctx = await createTestCaller();
  const { db } = ctx;
  const personId = await seedPerson(db, "Mix Person");
  const jobId = seedJob(db, personId, { annualSalary: "100000", ...job });
  const perfId = seedPerformanceAccount(db, { ownerPersonId: personId });
  const accountId = db
    .insert(sqliteSchema.contributionAccounts)
    .values({
      personId,
      jobId,
      accountType: "401k",
      parentCategory: "Retirement",
      taxTreatment: "pre_tax",
      employerMatchType: "none",
      isActive: true,
      performanceAccountId: perfId,
      ...row,
    })
    .returning({ id: sqliteSchema.contributionAccounts.id })
    .get().id;
  const profileId = seedContributionProfile(db, {
    name: "Mix profile",
    contributionActiveFields: {
      contributionAccounts: {
        [String(accountId)]: {
          ...contribution,
          ...(fromBonus ? { fromBonus: true } : {}),
        },
      },
      deductions: {},
    },
  });
  db.delete(sqliteSchema.appSettings)
    .where(eq(sqliteSchema.appSettings.key, SK_ACTIVE_CONTRIB_PROFILE_ID))
    .run();
  db.insert(sqliteSchema.appSettings)
    .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: profileId })
    .run();
  // The job with no entry in the active Salary Profile: its pay is unknown.
  if (noPay) db.update(sqliteSchema.salaryProfiles).set({ salaries: {} }).run();
  const mix = (await loadContributionMix(db as unknown as Db, asOf)).get(
    perfId,
  )!;
  ctx.cleanup();
  return mix;
}

describe("loadContributionMix", () => {
  it("counts what the bonus check takes only for an account set to fromBonus", async () => {
    const on = await mixFor(true, new Date(2026, 5, 15));
    const off = await mixFor(false, new Date(2026, 5, 15));
    // 10% of $100,000, plus 10% of the $10,000 bonus when taken from it.
    expect(on.employeePreTax).toBeCloseTo(11_000, 0);
    expect(off.employeePreTax).toBeCloseTo(10_000, 0);
  });

  it("a paycheck's worth leaves out the bonus check's part", async () => {
    const on = await mixFor(true, new Date(2026, 5, 15));
    const off = await mixFor(false, new Date(2026, 5, 15));
    expect(on.perContribution).toBeCloseTo(off.perContribution, 2);
  });

  it("the bonus check's part is still to come only before its date", async () => {
    const before = await mixFor(true, new Date(2026, 1, 1));
    const beforeOff = await mixFor(false, new Date(2026, 1, 1));
    const after = await mixFor(true, new Date(2026, 5, 15));
    const afterOff = await mixFor(false, new Date(2026, 5, 15));
    expect(before.remainingThisYear - beforeOff.remainingThisYear).toBeCloseTo(
      1_000,
      0,
    );
    expect(after.remainingThisYear).toBeCloseTo(afterOff.remainingThisYear, 2);
  });

  it("a job ending this year has only its own checks left (the engine's year-0 share)", async () => {
    // Biweekly from Jan 9, the job ends Jun 30, as of Apr 8: 13 checks this
    // year, 7 paid (Jan 9 … Apr 3), 6 left (Apr 17 … Jun 26). 500 a check is
    // 13,000 a year at the schedule's 26 checks; 6 left put in 3,000, not the
    // 19 paydays left in the year (9,500).
    const mix = await mixFor(
      false,
      new Date(2026, 3, 8),
      { anchorPayDate: "2026-01-09", endDate: "2026-06-30" },
      { contributionValue: "500", contributionMethod: "fixed_per_period" },
    );
    expect(mix.employeePreTax).toBeCloseTo(13_000, 0);
    expect(mix.remainingThisYear).toBeCloseTo(3_000, 0);
  });

  it("spreads a flat yearly employer amount over the year's 27 paydays", async () => {
    // Paydays Jan 1 to Dec 31, 2026; $288 a check is $7,488 on 26. By Mar 7 five are paid:
    // 288 x 22 = 6,336 and 950 x 22/27 = 774.07 to come; one check is 288 + 950/27 = 323.19.
    const mix = await mixFor(
      false,
      new Date(2026, 2, 7),
      { anchorPayDate: "2026-01-01" },
      { contributionValue: "288", contributionMethod: "fixed_per_period" },
      { employerMatchType: "fixed_annual", employerMatchValue: "950" },
    );
    expect(mix.remainingThisYear).toBeCloseTo(6_336 + 774.07, 2);
    expect(mix.perContribution).toBeCloseTo(323.19, 2);
  });

  it("a monthly row on a job ending this year stops at the job's last check", async () => {
    // The same job: its 13 of 26 checks are 6 months' worth. $500 a month, 3 months done by
    // Apr 8: 3 months left (1,500), not the year's 9 (4,500).
    const mix = await mixFor(
      false,
      new Date(2026, 3, 8),
      { anchorPayDate: "2026-01-09", endDate: "2026-06-30" },
      { contributionValue: "500", contributionMethod: "fixed_monthly" },
    );
    expect(mix.remainingThisYear).toBeCloseTo(1_500, 0);
  });

  it("a row with no job of its own stays a yearly amount by months when its person's job ends", async () => {
    // The engine's rule (partYearJob): 9 months left of $500, not the job's 3.
    const mix = await mixFor(
      false,
      new Date(2026, 3, 8),
      { anchorPayDate: "2026-01-09", endDate: "2026-06-30" },
      { contributionValue: "500", contributionMethod: "fixed_monthly" },
      { jobId: null, isPayrollDeducted: false },
    );
    expect(mix.remainingThisYear).toBeCloseTo(4_500, 0);
  });
});

describe("a person's own percent-of-pay row (no job of its own)", () => {
  const OWN = { jobId: null, isPayrollDeducted: true };
  const NO_BONUS = {};

  it("takes its percent of the person's job's pay, as that job's own row does", async () => {
    const asOf = new Date(2026, 5, 15);
    const own = await mixFor(false, asOf, NO_BONUS, TEN_PERCENT, OWN);
    const jobRow = await mixFor(false, asOf, NO_BONUS);
    // 10% of $100,000.
    expect(own.employeePreTax).toBeCloseTo(10_000, 0);
    expect(own.remainingThisYear).toBeCloseTo(jobRow.remainingThisYear, 2);
    expect(own.perContribution).toBeCloseTo(jobRow.perContribution, 2);
  });

  it("counts what the bonus check takes when it is set to fromBonus", async () => {
    const own = await mixFor(
      true,
      new Date(2026, 5, 15),
      undefined,
      TEN_PERCENT,
      OWN,
    );
    // 10% of $100,000, plus 10% of the $10,000 bonus.
    expect(own.employeePreTax).toBeCloseTo(11_000, 0);
  });

  it("takes the match on the person's job's pay", async () => {
    const own = await mixFor(
      false,
      new Date(2026, 5, 15),
      NO_BONUS,
      TEN_PERCENT,
      {
        ...OWN,
        employerMatchType: "percent_of_contribution",
        employerMatchRate: "0.5",
        employerMaxMatchPct: "0.06",
      },
    );
    // Half of the first 6% of $100,000.
    expect(own.employer).toBeCloseTo(3_000, 0);
  });

  it("follows a job that started this year from its first day", async () => {
    const job = { startDate: "2026-07-01", anchorPayDate: "2026-07-10" };
    const asOf = new Date(2026, 8, 1);
    const own = await mixFor(false, asOf, job, TEN_PERCENT, OWN);
    const jobRow = await mixFor(false, asOf, job);
    expect(own.employeePreTax).toBeGreaterThan(0);
    expect(own.employeePreTax).toBeCloseTo(jobRow.employeePreTax, 2);
    expect(own.remainingThisYear).toBeCloseTo(jobRow.remainingThisYear, 2);
  });

  it("plans $0 when the person's job has no pay recorded", async () => {
    const own = await mixFor(
      false,
      new Date(2026, 5, 15),
      NO_BONUS,
      TEN_PERCENT,
      OWN,
      true,
    );
    expect(own.employeePreTax).toBe(0);
  });

  it("takes each person's own job's pay in a household of two", async () => {
    const ctx = await createTestCaller();
    const { db } = ctx;
    const people = [
      { name: "Alex", salary: "100000" },
      { name: "Sam", salary: "60000" },
    ].map(async ({ name, salary }) => {
      const personId = await seedPerson(db, name);
      seedJob(db, personId, { annualSalary: salary });
      const perfId = seedPerformanceAccount(db, { ownerPersonId: personId });
      const id = db
        .insert(sqliteSchema.contributionAccounts)
        .values({
          personId,
          jobId: null,
          isPayrollDeducted: true,
          accountType: "401k",
          parentCategory: "Retirement",
          taxTreatment: "pre_tax",
          employerMatchType: "none",
          isActive: true,
          performanceAccountId: perfId,
        })
        .returning({ id: sqliteSchema.contributionAccounts.id })
        .get().id;
      return { personId, perfId, id };
    });
    const [alex, sam] = [await people[0]!, await people[1]!];
    const profileId = seedContributionProfile(db, {
      name: "Two people",
      contributionActiveFields: {
        contributionAccounts: {
          [String(alex.id)]: TEN_PERCENT,
          [String(sam.id)]: TEN_PERCENT,
        },
        deductions: {},
      },
    });
    db.delete(sqliteSchema.appSettings)
      .where(eq(sqliteSchema.appSettings.key, SK_ACTIVE_CONTRIB_PROFILE_ID))
      .run();
    db.insert(sqliteSchema.appSettings)
      .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: profileId })
      .run();
    const mix = await loadContributionMix(
      db as unknown as Db,
      new Date(2026, 5, 15),
    );
    ctx.cleanup();
    expect(mix.get(alex.perfId)!.employeePreTax).toBeCloseTo(10_000, 0);
    expect(mix.get(sam.perfId)!.employeePreTax).toBeCloseTo(6_000, 0);
    expect(
      mix.get(sam.perfId)!.byPerson.get(sam.personId)!.employeePreTax,
    ).toBeCloseTo(6_000, 0);
  });
});
