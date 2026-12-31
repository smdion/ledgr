/**
 * A full household (the debt-payoff demo plus a row in each table it leaves
 * empty) comes back identical through an import and a version restore, on
 * SQLite and PostgreSQL. Static imports load no db module.
 */
import { it, expect } from "vitest";
import { eq } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { VERSION_TABLE_NAMES } from "@/lib/db/backup/version-tables";
import { BUDGET_API_SERVICE_VALUES } from "@/lib/config/budget-apps";
import type { YearCloseRecord } from "@/lib/db/shapes/year-close-record";
import { admin } from "../fixtures/restore-callers";
import type { FenceDb } from "./backup-fence-cases";
import {
  app as ladder,
  exported,
  sortedRows,
} from "./same-version-restore-cases";

/** A closed year's record with a recorded part, a missing one, a null and fractions. */
const YEAR_CLOSE_RECORD = {
  year: 2025,
  recordedOn: "2026-01-05",
  record: {
    profiles: {
      retirement: "Invented plan",
      salary: "Invented pay",
      contribution: null,
      budget: "Invented budget",
    },
    verdict: { status: "notRecorded", reason: "failed" },
    targetMix: {
      status: "recorded",
      glidePath: { key: "default", label: "Balanced", source: null },
      age: 41,
      classes: [
        { name: "Invented stocks", target: 0.625 },
        { name: "Invented bonds", target: 0.375 },
      ],
    },
    matchTerms: { status: "notRecorded", reason: "notSetUp" },
    takeHome: { status: "notRecorded", reason: "noPay" },
  },
} satisfies {
  year: number;
  recordedOn: string;
  record: YearCloseRecord;
};

async function app() {
  const schema = await import("@/lib/db/schema");
  const { encryptJson } = await import("@/lib/crypto");
  return { schema, ...(await ladder()), encryptJson };
}

/** The first row's id of a table the demo fills. */
async function firstId(
  db: FenceDb["db"],
  table: PgTable & { id: AnyPgColumn },
): Promise<number> {
  const rows = await db.select({ id: table.id }).from(table);
  const id = Math.min(...rows.map((r) => Number(r.id)));
  if (!Number.isFinite(id)) throw new Error("the demo seed left a table empty");
  return id;
}

/** The demo household, then a row in each backed-up table it leaves empty. */
async function seedFullHousehold(db: FenceDb["db"]) {
  const { schema: s, seed, encryptJson } = await app();
  await seed(db, "debt-payoff");
  const personId = await firstId(db, s.people);
  const jobId = await firstId(db, s.jobs);
  await db
    .update(s.jobs)
    .set({
      afterTaxContributionAmount: "1234.50",
      afterTaxContributionYear: 2026,
      firstCheckEarlyYear: 2026,
    })
    .where(eq(s.jobs.id, jobId));
  await db
    .update(s.people)
    .set({ medicareStart: "2058-03" })
    .where(eq(s.people.id, personId));
  const goalId = await firstId(db, s.savingsGoals);
  const loanId = await firstId(db, s.mortgageLoans);
  const performanceAccountId = await firstId(db, s.performanceAccounts);
  const budgetItemId = await firstId(db, s.budgetItems);
  const budgetProfileId = await firstId(db, s.budgetProfiles);
  const retirementProfileId = await firstId(db, s.retirementProfiles);
  const salaryProfileId = await firstId(db, s.salaryProfiles);
  const contributionProfileId = await firstId(db, s.contributionProfiles);
  const assetClassId = await firstId(db, s.assetClassParams);
  const presetId = await firstId(db, s.simulationPresets);

  // The column's type is the decrypted config; it stores the envelope.
  await db.insert(s.apiConnections).values([
    {
      service: "ynab",
      config: encryptJson({
        accessToken: "invented-token",
        budgetId: "b-1",
      }) as never,
    },
    {
      service: "actual",
      config: encryptJson({
        serverUrl: "https://actual.example.invalid",
        apiKey: "invented-key",
        budgetSyncId: "sync-1",
      }) as never,
    },
  ]);
  await db.insert(s.localAdmins).values({
    email: "admin@example.invalid",
    passwordHash: "invented-hash",
    name: "Invented Admin",
  });
  await db.insert(s.scenarios).values({
    name: "Invented Plan",
    budgetProfileId,
    contributionProfileId,
    salaryProfileId,
    retirementProfileId,
  });
  await db
    .insert(s.brokerageGoals)
    .values({ name: "Invented car", targetAmount: "30000", targetYear: 2030 });
  await db
    .insert(s.historicalNotes)
    .values({ year: 2025, field: "grossIncome", note: "Invented note" });
  await db.insert(s.yearCloseRecords).values(YEAR_CLOSE_RECORD);
  // As the bridge leaves them: a year's money no account holds, and the total it came from.
  const oldTotal = {
    year: 2019,
    category: "Brokerage",
    beginningBalance: "100",
    totalContributions: "20",
    yearlyGainLoss: "5",
    endingBalance: "125",
    employerContributions: "0",
    distributions: "0",
    fees: "0",
    rollovers: "0",
    lifetimeGains: "5",
    lifetimeContributions: "20",
    lifetimeMatch: "0",
  };
  await db.insert(s.performanceHistory).values(oldTotal);
  await db
    .insert(s.annualPerformanceBeforeBridge)
    .values({ ...oldTotal, isCurrentYear: false, isFinalized: true });
  await db.insert(s.loanHomeValuesBeforeBridge).values({
    loanId,
    propertyValuePurchase: "300000",
    propertyValueEstimated: "310000",
    usePurchaseOrEstimated: "purchase",
  });
  await db.insert(s.relocationScenarios).values({
    name: "Invented move",
    params: {
      currentProfileId: budgetProfileId,
      currentBudgetColumn: 0,
      currentExpenseOverride: null,
      relocationProfileId: budgetProfileId,
      relocationBudgetColumn: 0,
      relocationExpenseOverride: null,
      yearAdjustments: [],
      largePurchases: [],
      currentContributionProfileId: null,
      relocationContributionProfileId: null,
      moveYear: 2030,
    },
  });
  const [service] = await db
    .insert(s.utilityService)
    .values({ kind: "electric", providerName: "Invented Power" })
    .returning();
  await db
    .insert(s.utilityReading)
    .values({ serviceId: service!.id, year: 2025, month: 7, cost: "120.50" });
  await db.insert(s.simplefinBalanceSnapshots).values({
    snapshotDate: "2026-03-01",
    totalBalance: "10000",
    accountCount: 1,
  });
  const [security] = await db
    .insert(s.securities)
    .values({ name: "Invented Fund", ticker: "INVFD", kind: "mutual_fund" })
    .returning();
  await db.insert(s.securityFacts).values({
    securityId: security!.id,
    asOf: "2026-01-31",
    source: "user",
    expenseRatio: "0.0004",
  });
  await db
    .insert(s.historicalSalaries)
    .values({ personId, year: 2024, salary: "70000" });
  const [planned] = await db
    .insert(s.savingsPlannedTransactions)
    .values({
      goalId,
      transactionDate: "2026-05-01",
      amount: "250",
      description: "Invented transfer",
    })
    .returning();
  await db
    .insert(s.savingsPlannedTxSettlements)
    .values({ plannedTxId: planned!.id, occurrenceMonth: "2026-05-01" });
  await db
    .insert(s.savingsAllocationOverrides)
    .values({ goalId, monthDate: "2026-04-01", amount: "75" });
  await db
    .insert(s.selfLoans)
    .values({ fromGoalId: goalId, amount: "400", loanDate: "2026-02-01" });
  await db.insert(s.mortgageWhatIfScenarios).values({
    label: "Invented extra",
    extraMonthlyPrincipal: "200",
    loanId,
  });
  await db
    .insert(s.mortgageExtraPayments)
    .values({ loanId, amount: "1000", paymentDate: "2025-11-01" });
  await db.insert(s.retirementSalaryOverrides).values({
    profileId: retirementProfileId,
    personId,
    projectionYear: 2030,
    overrideSalary: "90000",
  });
  await db.insert(s.retirementBudgetChanges).values({
    profileId: retirementProfileId,
    projectionYear: 2035,
    overrideMonthlyBudget: "4000",
  });
  await db.insert(s.projectionOverrides).values({
    profileId: retirementProfileId,
    overrideType: "accumulation",
    overrides: [{ year: 2030, contributionRate: 0.1 }],
  });
  // Typed in an older version: nothing writes one now, and a backup still carries it.
  await db.insert(s.returnRateTable).values({ age: 40, rateOfReturn: "0.06" });
  await db.insert(s.retirementProfileGlidePaths).values({
    profileId: retirementProfileId,
    age: 40,
    assetClassId,
    allocation: "1",
  });
  await db
    .insert(s.simulationPresetGlidePaths)
    .values({ presetId, age: 40, assetClassId, allocation: "1" });
  await db
    .insert(s.paycheckDeductions)
    .values({ jobId, deductionName: "Invented dental", isPretax: true });
  await db
    .insert(s.paycheckEarnings)
    .values({ jobId, earningName: "Invented stipend" });
  await db
    .insert(s.accountBasis)
    .values({ performanceAccountId, ownerPersonId: personId, year: 2025 });
  await db.insert(s.savingsGoalCategoryLinks).values(
    BUDGET_API_SERVICE_VALUES.map((service) => ({
      savingsGoalId: goalId,
      service,
      categoryId: `${service}-goal`,
    })),
  );
  await db.insert(s.budgetItemCategoryLinks).values(
    BUDGET_API_SERVICE_VALUES.map((service) => ({
      budgetItemId,
      service,
      categoryId: `${service}-line`,
    })),
  );
  const [feed] = await db
    .insert(s.simplefinAccounts)
    .values({
      externalAccountId: "ext-1",
      orgName: "Invented Bank",
      accountName: "Invented Brokerage",
      lastBalance: "10000",
      linkedPerformanceAccountId: performanceAccountId,
    })
    .returning();
  await db.insert(s.simplefinAccountBalances).values({
    simplefinAccountId: feed!.id,
    // A whole second, so SQLite's seconds column gives it back unchanged.
    balanceDate: new Date("2026-03-01T12:00:00.000Z"),
    balance: "10000",
  });
  await db.insert(s.holdingObservations).values({
    simplefinAccountId: feed!.id,
    securityId: security!.id,
    asOf: "2026-03-01",
    shares: "12.34567891",
    source: "simplefin",
  });
  await db.insert(s.investmentTransactions).values({
    simplefinAccountId: feed!.id,
    externalId: "tx-1",
    posted: "2026-02-15",
    amount: "-50",
    description: "Invented fee",
  });
  const [period] = await db
    .insert(s.holdingPeriods)
    .values({ performanceAccountId, startDate: "2025-01-01", basis: "user" })
    .returning();
  await db.insert(s.holdingPeriodWeights).values({
    holdingPeriodId: period!.id,
    securityId: security!.id,
    weight: "1",
  });
}

export function fullHouseholdRestoreCases(fresh: () => Promise<FenceDb>) {
  it("a full household's backup holds a row in every backed-up table, and an import into an empty database gives each back identical", async () => {
    const first = await fresh();
    let backup: Awaited<ReturnType<typeof exported>>;
    try {
      await seedFullHousehold(first.db);
      backup = await exported(first.db);
    } finally {
      await first.done();
    }
    const empty = VERSION_TABLE_NAMES.filter(
      (t) => (backup.tables[t] ?? []).length === 0,
    );
    expect(empty).toEqual([]);

    const second = await fresh();
    try {
      const { importBackup } = await app();
      await importBackup(second.db, structuredClone(backup), admin);
      expect(sortedRows((await exported(second.db)).tables)).toEqual(
        sortedRows(backup.tables),
      );
    } finally {
      await second.done();
    }
  }, 60_000);

  it("a backup from before closed years were recorded restores: its closed year has a close record with nothing recorded", async () => {
    const { db, done } = await fresh();
    try {
      const { importBackup, schema } = await app();
      await seedFullHousehold(db);
      const backup = structuredClone(await exported(db));
      backup.schemaVersion = "0009_v012_intl_history";
      delete backup.tables.year_close_records;
      delete backup.tables.performance_history;
      // It stored Performance's totals.
      const totals = backup.tables.annual_performance_before_bridge!;
      delete backup.tables.annual_performance_before_bridge;
      // Nor does a backup that old hold what a budget line counts as: the restore fills it.
      const withoutCountsAs = (tables: typeof backup.tables) => ({
        ...tables,
        budget_items: (tables.budget_items as Record<string, unknown>[]).map(
          ({ counts_as: _filled, ...line }) => line,
        ),
      });
      backup.tables = withoutCountsAs(backup.tables);
      const old = structuredClone(backup);
      old.tables.annual_performance = structuredClone(totals);
      await importBackup(db, old, admin);
      expect(await db.select().from(schema.yearCloseRecords)).toEqual([
        expect.objectContaining({ year: 2019, recordedOn: null, record: null }),
      ]);
      const {
        year_close_records: _none,
        performance_history: history,
        annual_performance_before_bridge: kept,
        ...rest
      } = (await exported(db)).tables;
      // The restore converts a backup that old, its Performance totals with it.
      expect(history).toEqual([
        expect.objectContaining({ year: 2019, category: "Brokerage" }),
      ]);
      expect(kept).toHaveLength(totals.length);
      expect(sortedRows(withoutCountsAs(rest))).toEqual(
        sortedRows(backup.tables),
      );
    } finally {
      await done();
    }
  }, 60_000);

  it("a backup from before the active profile was marked on its row restores with the one each setting named, and the others kept", async () => {
    const { db, done } = await fresh();
    try {
      const { importBackup, schema: s } = await app();
      await seedFullHousehold(db);
      const kinds = [
        ["contribution_profiles", "active_contrib_profile_id"],
        ["salary_profiles", "active_salary_profile_id"],
        ["retirement_profiles", "active_retirement_profile_id"],
      ] as const;
      const tables = [
        s.contributionProfiles,
        s.salaryProfiles,
        s.retirementProfiles,
      ];
      const second: number[] = [];
      for (const table of tables) {
        const [made] = await db
          .insert(table)
          .values({ name: "Invented second" })
          .returning({ id: table.id });
        second.push(made!.id);
      }
      const backup = structuredClone(await exported(db));
      backup.schemaVersion = "0020_v0126_portfolio_brokerage_only";
      const settings = (
        backup.tables.app_settings as Record<string, unknown>[]
      ).filter((r) => !String(r["key"]).includes("active_"));
      const lastId = Math.max(0, ...settings.map((r) => Number(r["id"])));
      kinds.forEach(([table, key], i) => {
        for (const row of backup.tables[table] as Record<string, unknown>[])
          delete row["is_active"];
        const id = second[i]!;
        settings.push({
          id: lastId + 1 + i,
          key,
          value: backup.sourceDialect === "sqlite" ? String(id) : id,
        });
      });
      backup.tables.app_settings = settings;
      await importBackup(db, backup, admin);
      for (const [i, table] of tables.entries()) {
        const rows = await db
          .select({ id: table.id, isActive: table.isActive })
          .from(table);
        expect(rows.length).toBeGreaterThan(1);
        expect(rows.filter((r) => r.isActive).map((r) => r.id)).toEqual([
          second[i],
        ]);
      }
    } finally {
      await done();
    }
  }, 60_000);

  it("a backup from before after-tax money could be entered restores it as not entered, never $0", async () => {
    const { db, done } = await fresh();
    try {
      const { importBackup, schema } = await app();
      await seedFullHousehold(db);
      const backup = structuredClone(await exported(db));
      backup.schemaVersion = "0010_v012_year_close_records";
      const jobRows = backup.tables.jobs as Record<string, unknown>[];
      for (const job of jobRows) {
        delete job.after_tax_contribution_amount;
        delete job.after_tax_contribution_year;
      }
      await importBackup(db, backup, admin);
      const jobs = await db.select().from(schema.jobs);
      expect(jobs.length).toBeGreaterThan(0);
      for (const job of jobs)
        expect(job).toMatchObject({
          afterTaxContributionAmount: null,
          afterTaxContributionYear: null,
        });
    } finally {
      await done();
    }
  }, 60_000);

  it("a backup from before a Medicare month could be entered restores it as not entered", async () => {
    const { db, done } = await fresh();
    try {
      const { importBackup, schema } = await app();
      await seedFullHousehold(db);
      const backup = structuredClone(await exported(db));
      backup.schemaVersion = "0014_v0124_figures_through";
      const peopleRows = backup.tables.people as Record<string, unknown>[];
      for (const person of peopleRows) delete person.medicare_start;
      await importBackup(db, backup, admin);
      const people = await db.select().from(schema.people);
      expect(people.length).toBeGreaterThan(0);
      for (const person of people) expect(person.medicareStart).toBeNull();
    } finally {
      await done();
    }
  }, 60_000);

  it("a backup from before a year's paychecks could be picked restores with nothing picked", async () => {
    const { db, done } = await fresh();
    try {
      const { importBackup, schema } = await app();
      await seedFullHousehold(db);
      const backup = structuredClone(await exported(db));
      backup.schemaVersion = "0016_v0124_limited_account_scaling";
      const jobRows = backup.tables.jobs as Record<string, unknown>[];
      for (const job of jobRows) {
        delete job.first_check_early_year;
        delete job.first_check_on_time_year;
      }
      await importBackup(db, backup, admin);
      const jobs = await db.select().from(schema.jobs);
      expect(jobs.length).toBeGreaterThan(0);
      for (const job of jobs)
        expect(job).toMatchObject({
          firstCheckEarlyYear: null,
          firstCheckOnTimeYear: null,
        });
    } finally {
      await done();
    }
  }, 60_000);

  it("a v0.12.7 backup restores with no January 1 check answered as paid on its day, its early one kept", async () => {
    const { db, done } = await fresh();
    try {
      const { importBackup, schema } = await app();
      await seedFullHousehold(db);
      const backup = structuredClone(await exported(db));
      backup.schemaVersion = "0020_v0126_portfolio_brokerage_only";
      const jobRows = backup.tables.jobs as Record<string, unknown>[];
      for (const job of jobRows) delete job.first_check_on_time_year;
      await importBackup(db, backup, admin);
      const jobs = await db.select().from(schema.jobs);
      expect(jobs.map((job) => job.firstCheckEarlyYear)).toContain(2026);
      for (const job of jobs) expect(job.firstCheckOnTimeYear).toBeNull();
    } finally {
      await done();
    }
  }, 60_000);

  it("a January 1 check answered as paid on its day comes back from a backup", async () => {
    const { db, done } = await fresh();
    try {
      const { importBackup, schema } = await app();
      await seedFullHousehold(db);
      const jobId = await firstId(db, schema.jobs);
      const answer = (firstCheckOnTimeYear: number | null) =>
        db
          .update(schema.jobs)
          .set({ firstCheckEarlyYear: null, firstCheckOnTimeYear })
          .where(eq(schema.jobs.id, jobId));
      await answer(2027);
      const backup = structuredClone(await exported(db));
      await answer(null);
      await importBackup(db, backup, admin);
      const [job] = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, jobId));
      expect(job).toMatchObject({
        firstCheckEarlyYear: null,
        firstCheckOnTimeYear: 2027,
      });
    } finally {
      await done();
    }
  }, 60_000);

  it("a full household's version restore gives back every table identical after every table is emptied", async () => {
    const { db, done } = await fresh();
    try {
      const { createVersion, restoreVersion } = await app();
      const { truncateTables } = await import("@/lib/db/compat");
      await seedFullHousehold(db);
      const before = await exported(db);
      const version = await createVersion(db, {
        name: "before edit",
        type: "manual",
        createdBy: "test",
      });
      await truncateTables(db as never, [...VERSION_TABLE_NAMES]);
      const held = Object.entries((await exported(db)).tables).filter(
        ([, rows]) => rows.length > 0,
      );
      expect(held).toEqual([]);

      await restoreVersion(db, version.id, admin);
      expect(sortedRows((await exported(db)).tables)).toEqual(
        sortedRows(before.tables),
      );
    } finally {
      await done();
    }
  }, 60_000);
}
