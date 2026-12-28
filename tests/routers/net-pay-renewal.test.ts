/**
 * A change to anything a job's net pay per check reads renews the active Salary Profile's saved
 * extra-paycheck net pay, and the planned savings rows built from it follow (DESIGN § What is stored though it could be computed).
 */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  adminSession,
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerson,
  seedSavingsGoal,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import {
  computeJobNetPayPerCheck,
  requireJobNetPay,
} from "@/server/services/paycheck/job-net-pay";
import { contributionRouter } from "@/server/routers/contribution";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { paycheckRouter } from "@/server/routers/paycheck";
import { salaryProfileRouter } from "@/server/routers/salary-profiles";
import { savingsRouter } from "@/server/routers/savings";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  contributionProfile: contributionProfileRouter,
  paycheck: paycheckRouter,
  salaryProfile: salaryProfileRouter,
  savings: savingsRouter,
});

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
type Household = {
  personId: number;
  jobId: number;
  accountId: number;
  deductionId: number;
  profileId: number;
  otherProfileId: number;
};

const CONTRIB = {
  contributionValue: "200",
  contributionMethod: "fixed_per_period",
} as const;
const DEDUCTION = { amountPerPeriod: "50" };

/** One person, one job routing every extra paycheck to a goal, a 401(k) and a pre-tax deduction. */
async function household(ctx: Ctx): Promise<Household> {
  const personId = await seedPerson(ctx.db, "Alex");
  const jobId = seedJob(ctx.db, personId, { anchorPayDate: "2026-01-02" });
  const accountId = seedContributionAccount(ctx.db, { personId, jobId });
  const [deduction] = ctx.db
    .insert(schema.paycheckDeductions)
    .values({ jobId, deductionName: "Dental", isPretax: true })
    .returning()
    .all();
  const fields = {
    contributionAccounts: { [accountId]: CONTRIB },
    deductions: { [deduction!.id]: DEDUCTION },
  };
  const profileId = seedContributionProfile(ctx.db, {
    name: "Active",
    contributionActiveFields: fields,
  });
  const otherProfileId = seedContributionProfile(ctx.db, {
    name: "Other",
    contributionActiveFields: {
      ...fields,
      contributionAccounts: {
        [accountId]: { ...CONTRIB, contributionValue: "500" },
      },
    },
  });
  await ctx.caller.contributionProfile.setActive({ id: profileId });
  const goalId = seedSavingsGoal(ctx.db);
  await ctx.caller.savings.extraPaycheckRouting.save({
    jobId,
    rules: [{ from: "2026-01", to: null, splits: [{ goalId, pct: 100 }] }],
  });
  return {
    personId,
    jobId,
    accountId,
    deductionId: deduction!.id,
    profileId,
    otherProfileId,
  };
}

const storedPay = (ctx: Ctx, jobId: number) => {
  const [row] = ctx.db.select().from(schema.salaryProfiles).all();
  const salaries = row!.salaries as Record<
    string,
    { extraPaycheckRouting: { baseNetPayPerCheck: number } }
  >;
  return salaries[jobId]!.extraPaycheckRouting.baseNetPayPerCheck;
};

const plannedAmounts = (ctx: Ctx) =>
  ctx.db
    .select({ amount: schema.savingsPlannedTransactions.amount })
    .from(schema.savingsPlannedTransactions)
    .where(eq(schema.savingsPlannedTransactions.source, "rule"))
    .all()
    .map((r) => Number(r.amount));

/** Each writer of a net-pay input, as one change that moves the job's net pay per check. */
const WRITES: [string, (ctx: Ctx, h: Household) => Promise<unknown>][] = [
  [
    "a contribution's amount in the active Contribution Profile",
    (ctx, h) =>
      ctx.caller.contributionProfile.setAccountActiveFields({
        profileId: h.profileId,
        accountId: h.accountId,
        fields: { ...CONTRIB, contributionValue: "300" },
      }),
  ],
  [
    "the active Contribution Profile's whole values",
    (ctx, h) =>
      ctx.caller.contributionProfile.update({
        id: h.profileId,
        contributionActiveFields: {
          contributionAccounts: {
            [h.accountId]: { ...CONTRIB, contributionValue: "300" },
          },
          deductions: { [h.deductionId]: DEDUCTION },
        },
      }),
  ],
  [
    "a deduction's amount in the active Contribution Profile",
    (ctx, h) =>
      ctx.caller.contributionProfile.setDeductionActiveFields({
        profileId: h.profileId,
        deductionId: h.deductionId,
        fields: { amountPerPeriod: "150" },
      }),
  ],
  [
    "the active Contribution Profile switch",
    (ctx, h) =>
      ctx.caller.contributionProfile.setActive({ id: h.otherProfileId }),
  ],
  [
    "a deduction's tax treatment",
    (ctx, h) =>
      ctx.caller.paycheck.deductions.update({
        id: h.deductionId,
        jobId: h.jobId,
        deductionName: "Dental",
        isPretax: false,
        ficaExempt: false,
      }),
  ],
  [
    "a deduction's removal",
    (ctx, h) => ctx.caller.paycheck.deductions.delete({ id: h.deductionId }),
  ],
  [
    "a contribution account's tax treatment",
    (ctx, h) =>
      ctx.caller.contribution.accounts.update({
        id: h.accountId,
        personId: h.personId,
        jobId: h.jobId,
        accountType: "401k",
        taxTreatment: "tax_free",
        employerMatchType: "none",
      }),
  ],
  [
    "a contribution account turned off",
    (ctx, h) =>
      ctx.caller.contribution.accounts.setActive({
        id: h.accountId,
        isActive: false,
      }),
  ],
  [
    "a contribution account's removal",
    (ctx, h) => ctx.caller.contribution.accounts.delete({ id: h.accountId }),
  ],
];

describe("the saved extra-paycheck net pay follows its net-pay inputs", () => {
  it.each(WRITES)("renewed on %s", async (_name, write) => {
    const ctx = await createTestCaller(adminSession);
    try {
      const h = await household(ctx);
      const before = storedPay(ctx, h.jobId);
      expect(plannedAmounts(ctx)).toContain(before);

      await write(ctx, h);

      const now = requireJobNetPay(
        await computeJobNetPayPerCheck(ctx.rawDb, h.jobId, new Date()),
      );
      expect(now.netPayPerCheck).not.toBe(before);
      expect(storedPay(ctx, h.jobId)).toBe(now.netPayPerCheck);
      const planned = plannedAmounts(ctx);
      expect(planned.length).toBeGreaterThan(0);
      expect(new Set(planned)).toEqual(new Set([now.netPayPerCheck]));
    } finally {
      ctx.cleanup();
    }
  });

  it("a switch to a Salary Profile with no routing removes the old profile's rows", async () => {
    const ctx = await createTestCaller(adminSession);
    try {
      await household(ctx);
      expect(plannedAmounts(ctx).length).toBeGreaterThan(0);
      const [other] = ctx.db
        .insert(schema.salaryProfiles)
        .values({ name: "No routing", salaries: {} })
        .returning()
        .all();
      await ctx.caller.salaryProfile.setActive({ id: other!.id });
      expect(plannedAmounts(ctx)).toEqual([]);
    } finally {
      ctx.cleanup();
    }
  });

  it("an edit to another Contribution Profile leaves it as saved", async () => {
    const ctx = await createTestCaller(adminSession);
    try {
      const h = await household(ctx);
      const before = storedPay(ctx, h.jobId);
      await ctx.caller.contributionProfile.setAccountActiveFields({
        profileId: h.otherProfileId,
        accountId: h.accountId,
        fields: { ...CONTRIB, contributionValue: "900" },
      });
      expect(storedPay(ctx, h.jobId)).toBe(before);
    } finally {
      ctx.cleanup();
    }
  });
});
