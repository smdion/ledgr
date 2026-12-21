/**
 * The rarer writers of a net-pay input renew the saved extra-paycheck net pay too: tax tables, the
 * settings that size the IRS caps (moving pay only where a contribution sits at its limit), and a
 * Versions restore or import, which leave the backup's net pay and rows as today's inputs give them.
 * Tables that change with no write (a release's, or a new year's) renew at start and on Jan 1.
 */
import "./setup-mocks";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/config/tax-data-sync", async (original) => {
  const { TEST_TAX_DATA_KEY: k } = await import("../helpers/tax-data-keys");
  return {
    ...(await original<object>()),
    TAX_DATA_PUBLIC_KEYS: [{ keyId: k.keyId, publicKey: k.publicKey }],
  };
});

import { TEST_TAX_DATA_KEY } from "../helpers/tax-data-keys";
import { readTaxData } from "../helpers/tax-data";
import { signTaxData } from "@/lib/tax-data/signature";
import { cookies } from "next/headers";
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
import { exportBackup } from "@/lib/db/backup/version-logic";
import { POST } from "@/app/api/versions/import/route";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { peopleProcedures } from "@/server/routers/people";
import { retirementRouter } from "@/server/routers/retirement";
import { savingsRouter } from "@/server/routers/savings";
import { settingsRouter } from "@/server/routers/settings";
import { versionRouter } from "@/server/routers/version";
import { netPayInputChanged } from "@/server/services/paycheck/net-pay-renewal";

const createTestCaller = createTestCallerFor({
  contributionProfile: contributionProfileRouter,
  ...peopleProcedures,
  retirement: retirementRouter,
  savings: savingsRouter,
  settings: settingsRouter,
  version: versionRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
const YEAR = new Date().getFullYear();

/** Alex's job (and Sam's, married to Alex, with `withSpouse`) routes every extra paycheck to a
 *  goal; each job pays `perCheck` into an account of `accountType` (HSA: family coverage). */
async function household(
  ctx: Ctx,
  { perCheck = "3000", accountType = "401k", withSpouse = false } = {},
) {
  const alex = await seedPerson(ctx.db, "Alex");
  const people = withSpouse ? [alex, await seedPerson(ctx.db, "Sam")] : [alex];
  if (withSpouse)
    for (const [id, spouse] of [people, [...people].reverse()])
      ctx.db
        .update(schema.people)
        .set({ spousePersonId: spouse })
        .where(eq(schema.people.id, id!))
        .run();
  const goalId = seedSavingsGoal(ctx.db);
  const accounts: Record<string, Record<string, unknown>> = {};
  const jobIds = people.map((personId) => {
    const jobId = seedJob(ctx.db, personId, { anchorPayDate: `${YEAR}-01-02` });
    const hsa = accountType === "hsa";
    const id = seedContributionAccount(ctx.db, {
      personId,
      jobId,
      accountType,
      ...(hsa && { taxTreatment: "hsa", hsaCoverageType: "family" }),
    });
    accounts[id] = {
      contributionValue: perCheck,
      contributionMethod: "fixed_per_period",
    };
    return jobId;
  });
  const profileId = seedContributionProfile(ctx.db, {
    contributionActiveFields: {
      contributionAccounts: accounts,
      deductions: {},
    },
  });
  await ctx.caller.contributionProfile.setActive({ id: profileId });
  for (const jobId of jobIds)
    await ctx.caller.savings.extraPaycheckRouting.save({
      jobId,
      rules: [{ from: `${YEAR}-01`, to: null, splits: [{ goalId, pct: 100 }] }],
    });
  return { alex, jobIds };
}

const salaries = (ctx: Ctx) =>
  ctx.db.select().from(schema.salaryProfiles).all()[0]!.salaries as Record<
    string,
    { extraPaycheckRouting: { baseNetPayPerCheck: number } }
  >;
const stored = (ctx: Ctx, jobIds: number[]) =>
  jobIds.map(
    (id) => salaries(ctx)[id]!.extraPaycheckRouting.baseNetPayPerCheck,
  );
const computed = async (ctx: Ctx, jobIds: number[], asOf = new Date()) => {
  const pays = [];
  for (const id of jobIds)
    pays.push(
      requireJobNetPay(await computeJobNetPayPerCheck(ctx.rawDb, id, asOf))
        .netPayPerCheck,
    );
  return pays;
};
const planned = (ctx: Ctx) =>
  new Set(
    ctx.db
      .select({ amount: schema.savingsPlannedTransactions.amount })
      .from(schema.savingsPlannedTransactions)
      .where(eq(schema.savingsPlannedTransactions.source, "rule"))
      .all()
      .map((r) => Number(r.amount)),
  );

/** Asserts `write` moved the jobs' net pay, and the saved amount and the planned rows followed
 *  (the jobs share a pay date and a goal: one row holds both checks). */
async function expectRenewed(ctx: Ctx, jobIds: number[], write: () => unknown) {
  const before = stored(ctx, jobIds);
  await write();
  const now = await computed(ctx, jobIds);
  expect(now).not.toEqual(before);
  expect(stored(ctx, jobIds)).toEqual(now);
  const both = now.reduce((sum, pay) => sum + pay, 0);
  expect(planned(ctx)).toEqual(new Set([Math.round(both * 100) / 100]));
}

const withCtx = (test: (ctx: Ctx) => Promise<void>) => async () => {
  const ctx = await createTestCaller(adminSession);
  try {
    await test(ctx);
  } finally {
    ctx.cleanup();
    vi.unstubAllEnvs();
  }
};

const limit401k = async (ctx: Ctx) =>
  (await ctx.caller.settings.contributionLimits.list()).find(
    (r) => r.taxYear === YEAR && r.limitType === "401k_employee_limit",
  )!;
const lowerLimit = async (ctx: Ctx) => {
  const row = await limit401k(ctx);
  await ctx.caller.settings.contributionLimits.update({
    id: row.id,
    taxYear: YEAR,
    limitType: row.limitType,
    value: String(Number(row.value) - 1000),
    notes: row.notes,
  });
};

describe("tax tables", () => {
  it(
    "a withholding table edit renews",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx, { perCheck: "200" });
      await expectRenewed(ctx, jobIds, async () => {
        for (const row of await ctx.caller.settings.taxBrackets.list())
          if (row.taxYear === YEAR)
            await ctx.caller.settings.taxBrackets.update({
              id: row.id,
              taxYear: YEAR,
              filingStatus: row.filingStatus,
              w4Checkbox: row.w4Checkbox,
              brackets: row.brackets.map((b) => ({
                ...b,
                rate: Math.min(1, b.rate + 0.02),
              })),
            });
      });
    }),
  );

  it(
    "a contribution limit edit renews a contribution at its limit",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx);
      await expectRenewed(ctx, jobIds, () => lowerLimit(ctx));
    }),
  );

  it(
    "an approved community update renews a contribution at its limit",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx);
      const file = readTaxData();
      file.dataVersion += 1;
      file.years[String(YEAR)]!.limits["401k_employee_limit"]!.value -= 1000;
      const fileText = JSON.stringify(file);
      const key = TEST_TAX_DATA_KEY.privateKey;
      ctx.db
        .insert(schema.taxDataUpdates)
        .values({
          dataVersion: file.dataVersion,
          fileText,
          signature: JSON.stringify([signTaxData(fileText, key, "test")]),
          status: "pending",
        })
        .run();
      const sync = ctx.caller.settings.taxDataSync;
      const { diffHash } = (await sync.computePreview())!;
      await expectRenewed(ctx, jobIds, () =>
        sync.approve({ dataVersion: file.dataVersion, diffHash }),
      );
    }),
  );

  it(
    "a contribution limit edit moves no contribution under its limit",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx, { perCheck: "200" });
      const before = stored(ctx, jobIds);
      await lowerLimit(ctx);
      expect(await computed(ctx, jobIds)).toEqual(before);
      expect(stored(ctx, jobIds)).toEqual(before);
    }),
  );
});

/** Raises `year`'s withholding rates by 2 points with no app write, as start-up's tax-data
 *  reconcile installs a release's tables. */
function raiseRatesDirectly(ctx: Ctx, year: number) {
  for (const row of ctx.db.select().from(schema.taxBrackets).all())
    if (row.taxYear === year)
      ctx.db
        .update(schema.taxBrackets)
        .set({
          brackets: row.brackets.map((b) => ({
            ...b,
            rate: Math.min(1, b.rate + 0.02),
          })),
        })
        .where(eq(schema.taxBrackets.id, row.id))
        .run();
}

/** What start-up and the new-year route run (instrumentation.node.ts). */
const renewForTables = (db: Ctx["rawDb"], asOf: Date) =>
  netPayInputChanged({ db, scope: { asOf } });

describe("tables that move net pay with no write", () => {
  it(
    "a release's new tables renew at start",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx, { perCheck: "200" });
      raiseRatesDirectly(ctx, YEAR);
      await expectRenewed(ctx, jobIds, () =>
        renewForTables(ctx.rawDb, new Date()),
      );
    }),
  );

  it(
    "Jan 1 renews with the new year's tables; two at once add no row twice",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx, { perCheck: "200" });
      await ctx.caller.settings.taxData.addYear({ year: YEAR + 1 });
      raiseRatesDirectly(ctx, YEAR + 1);
      const before = stored(ctx, jobIds);
      await renewForTables(ctx.rawDb, new Date());
      expect(stored(ctx, jobIds)).toEqual(before);
      const jan1 = new Date(YEAR + 1, 0, 1, 0, 5);
      await Promise.all([
        renewForTables(ctx.rawDb, jan1),
        renewForTables(ctx.rawDb, jan1),
      ]);
      const now = await computed(ctx, jobIds, jan1);
      expect(now).not.toEqual(before);
      expect(stored(ctx, jobIds)).toEqual(now);
      const years = Object.values(salaries(ctx)).map(
        (s) => (s.extraPaycheckRouting as { baseYear?: number }).baseYear,
      );
      expect(years).toEqual(jobIds.map(() => YEAR + 1));
      const rows = ctx.db
        .select()
        .from(schema.savingsPlannedTransactions)
        .where(eq(schema.savingsPlannedTransactions.source, "rule"))
        .all()
        .map((r) => `${r.goalId}:${r.transactionDate}`);
      expect(new Set(rows).size).toBe(rows.length);
    }),
  );

  it(
    "unchanged tables write nothing",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx);
      const before = stored(ctx, jobIds);
      ctx.db
        .update(schema.savingsPlannedTransactions)
        .set({ amount: "1234.56" })
        .where(eq(schema.savingsPlannedTransactions.source, "rule"))
        .run();
      await renewForTables(ctx.rawDb, new Date());
      expect(stored(ctx, jobIds)).toEqual(before);
      expect(planned(ctx)).toEqual(new Set([1234.56]));
    }),
  );
});

describe("settings that size a shared family HSA limit", () => {
  const married = (ctx: Ctx) =>
    ctx.caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value: "MFJ",
    });

  it(
    "the household's filing status renews",
    withCtx(async (ctx) => {
      const opts = { perCheck: "250", accountType: "hsa", withSpouse: true };
      const { jobIds } = await household(ctx, opts);
      await expectRenewed(ctx, jobIds, () => married(ctx));
    }),
  );

  it(
    "unlinking a spouse renews",
    withCtx(async (ctx) => {
      const opts = { perCheck: "250", accountType: "hsa", withSpouse: true };
      const { alex, jobIds } = await household(ctx, opts);
      // With three people, only the linked pair is on the joint return.
      await seedPerson(ctx.db, "Robin");
      await married(ctx);
      await expectRenewed(ctx, jobIds, () =>
        ctx.caller.people.setSpouse({ id: alex, spousePersonId: null }),
      );
    }),
  );

  it(
    "the active Retirement Profile's filing status renews",
    withCtx(async (ctx) => {
      const opts = { perCheck: "250", accountType: "hsa", withSpouse: true };
      const { alex, jobIds } = await household(ctx, opts);
      await expectRenewed(ctx, jobIds, () =>
        ctx.caller.retirement.retirementSettings.upsert({
          personId: alex,
          retirementAge: 65,
          endAge: 95,
          returnAfterRetirement: "0.05",
          annualInflation: "0.025",
          salaryAnnualIncrease: "0.03",
          filingStatus: "MFJ",
        }),
      );
    }),
  );
});

/** Saves a stale net pay and rows, as an older Ledgr could have left them in a backup. */
function makeStale(ctx: Ctx) {
  const [row] = ctx.db.select().from(schema.salaryProfiles).all();
  for (const entry of Object.values(row!.salaries))
    entry.extraPaycheckRouting!.baseNetPayPerCheck = 1234.56;
  ctx.db.update(schema.salaryProfiles).set({ salaries: row!.salaries }).run();
  ctx.db
    .update(schema.savingsPlannedTransactions)
    .set({ amount: "1234.56" })
    .where(eq(schema.savingsPlannedTransactions.source, "rule"))
    .run();
}

describe("a Versions restore or import", () => {
  it(
    "a restore renews the restored net pay and rebuilds its rows",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx);
      makeStale(ctx);
      const { id } = await ctx.caller.version.create({ name: "stale" });
      await expectRenewed(ctx, jobIds, () =>
        ctx.caller.version.restore({ id }),
      );
    }),
  );

  it(
    "a refused restore changes nothing",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx);
      makeStale(ctx);
      await expect(ctx.caller.version.restore({ id: 999 })).rejects.toThrow();
      expect(stored(ctx, jobIds)).toEqual(jobIds.map(() => 1234.56));
      expect(planned(ctx)).toEqual(new Set([1234.56]));
    }),
  );

  it(
    "an import renews the imported net pay and rebuilds its rows",
    withCtx(async (ctx) => {
      const { jobIds } = await household(ctx);
      makeStale(ctx);
      const backup = await exportBackup(ctx.rawDb, { asAdmin: true });
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("ALLOW_DEV_MODE", "true");
      vi.mocked(cookies).mockResolvedValueOnce({
        get: () => undefined,
      } as never);
      const body = new FormData();
      body.append("file", new File([JSON.stringify(backup)], "backup.json"));
      const request = { method: "POST", body };
      await expectRenewed(ctx, jobIds, () =>
        POST(new Request("http://localhost/api/versions/import", request)),
      );
    }),
  );
});
