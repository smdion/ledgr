/**
 * Write transactions run one at a time on PostgreSQL, under the household's
 * one lock, and read-merge-writes hold their row's lock too: overlapping
 * saves to one Salary Profile or one budget profile each land, none lost, a
 * single-statement save waits on a held row lock and isn't lost,
 * a job delete racing a Salary Profile write leaves no entry for it, mapping
 * adds and mapped-asset deletes on one service each land, a restore or import
 * keeps an Admin group's save it waited on, a version or backup started during
 * a restore holds the restored rows, a finalized year's edit carried
 * into a later year waits on that year's rebuild, and a viewer's save is
 * refused without waiting.
 *
 * Runs only when TEST_DATABASE_URL names a throwaway database (its name
 * must end in `_test`): the test drops and rebuilds its schemas. CI runs it
 * in the PostgreSQL job.
 */
// First: its mocks must be in place before any app module loads.
import {
  closeAppPool,
  dropAllSchemas,
  pointAtTestDatabase,
  skipWithoutPostgres,
} from "./setup-postgres";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
import type { Session } from "next-auth";
import { eq } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db";
import type { AppRouter } from "@/server/routers";
import { VERSION_TABLE_NAMES } from "@/lib/db/backup/version-tables";
import { BLANK_SALARY_ENTRY } from "@/lib/db/shapes/salary-entry-defaults";
import { admin as adminCaller } from "../fixtures/restore-callers";
import { runMigrator } from "./fresh-install-cases";

const sessionAs = (role: "admin" | "viewer"): Session => ({
  user: {
    id: `test-${role}`,
    name: `Test ${role}`,
    email: `${role}@test.local`,
    role,
  },
  expires: "2099-12-31T23:59:59.999Z",
});

const OVERLAPPING = 8;

describe.skipIf(skipWithoutPostgres)("row locks (PostgreSQL)", () => {
  let restoreEnv: () => void = () => {};
  let admin: pg.Client;
  let app: {
    db: typeof import("@/lib/db").db;
    schema: typeof import("@/lib/db/schema");
    lockedRow: typeof import("@/server/data/lock-row").lockedRow;
    caller: ReturnType<AppRouter["createCaller"]>;
    viewer: ReturnType<AppRouter["createCaller"]>;
  };
  const one = async (sql: string, params: unknown[] = []) =>
    (await admin.query<Record<string, unknown>>(sql, params)).rows[0]!;

  beforeAll(async () => {
    const testDatabase = pointAtTestDatabase("row-locks-pg");
    restoreEnv = testDatabase.restore;
    delete process.env.DEMO_ONLY;
    admin = new pg.Client({ connectionString: testDatabase.url });
    await admin.connect();
    await dropAllSchemas(admin);
    runMigrator();
    // Imported only after DATABASE_URL points at the test database: the db
    // module picks its dialect when it's first imported.
    const { appRouter } = await import("@/server/routers");
    const { createCallerFactory } = await import("@/server/trpc");
    const { db } = await import("@/lib/db");
    const callerAs = (role: "admin" | "viewer") =>
      createCallerFactory(appRouter)({
        db,
        session: sessionAs(role),
        source: { kind: "household" },
      });
    app = {
      db,
      schema: await import("@/lib/db/schema"),
      lockedRow: (await import("@/server/data/lock-row")).lockedRow,
      caller: callerAs("admin"),
      viewer: callerAs("viewer"),
    };
  }, 300_000);
  afterAll(async () => {
    await closeAppPool();
    if (admin) {
      await dropAllSchemas(admin);
      await admin.end();
    }
    restoreEnv();
  });

  /** A write transaction held open: `inside` runs in it, then it waits for `release`. */
  async function heldWrite(inside: (tx: DbOrTx) => Promise<unknown>) {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const holding = new Promise<void>((r) => (entered = r));
    const done = app.db.transaction(async (tx) => {
      await inside(tx);
      entered();
      await held;
    });
    done.catch(() => {}); // awaited by the test; a failed wait mustn't leave it unhandled
    await Promise.race([holding, done]);
    return { release, done };
  }

  /** Resolves once another session (or `sessions` of them) waits on a lock (of `event`, when given). */
  async function someoneWaits(event = "%", sessions = 1) {
    const deadline = Date.now() + 10_000;
    for (;;) {
      const waiting = await admin.query(
        "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND wait_event LIKE $1",
        [event],
      );
      if (waiting.rows.length >= sessions) return;
      if (Date.now() > deadline)
        throw new Error(
          `${waiting.rows.length} of ${sessions} waited on the lock`,
        );
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  it("a second write transaction waits for the first, whatever each writes, then reads what it committed", async () => {
    const { db, schema } = app;
    const { upsertSetting } = await import("@/server/data/settings");
    const first = await heldWrite((tx) =>
      upsertSetting(tx, "invented_turn", "first"),
    );
    const second = db.transaction(async (tx) => {
      await tx.insert(schema.budgetProfiles).values({
        name: "Invented second",
        columnLabels: ["Standard"],
      });
      const [row] = await tx
        .select({ value: schema.appSettings.value })
        .from(schema.appSettings)
        .where(eq(schema.appSettings.key, "invented_turn"));
      return row?.value;
    });
    try {
      await someoneWaits("advisory");
    } finally {
      first.release();
    }
    await first.done;
    expect(await second).toBe("first");
  });

  it("a transaction takes the lock again in a nested save without waiting for itself", async () => {
    const { mergeSettingAtomically } = await import("@/server/data/settings");
    await app.db.transaction(async (tx) => {
      await mergeSettingAtomically(
        tx as typeof app.db,
        "invented_nest",
        () => 1,
      );
      const { lockHousehold } = await import("@/lib/db/household-lock");
      await lockHousehold(tx);
    });
    const saved = await one(
      "SELECT value FROM app_settings WHERE key = 'invented_nest'",
    );
    expect(saved["value"]).toBe(1);
  });

  it("a page read, a saved version, a backup and another household's write don't wait for a write", async () => {
    const { db, schema } = app;
    const { createVersion, exportBackup } =
      await import("@/lib/db/backup/version-logic");
    const { lockHousehold } = await import("@/lib/db/household-lock");
    const { upsertSetting } = await import("@/server/data/settings");
    const write = await heldWrite((tx) =>
      upsertSetting(tx, "invented_open_write", 1),
    );
    try {
      await db.select().from(schema.appSettings);
      await createVersion(db, {
        name: "during a write",
        type: "manual",
        createdBy: "test",
      });
      await exportBackup(db);
      // A demo profile's schema: locked by name, as its build does, on a
      // snapshot transaction so only that lock is taken.
      await db.transaction((tx) => lockHousehold(tx, "demo_invented"), {
        isolationLevel: "repeatable read",
      });
    } finally {
      write.release();
    }
    await write.done;
  });

  it("a viewer's save is refused while a write is open: the role is checked before the lock", async () => {
    const { upsertSetting } = await import("@/server/data/settings");
    const write = await heldWrite((tx) =>
      upsertSetting(tx, "invented_viewer_wait", 1),
    );
    const { budget, growthModel, settings } = app.viewer;
    try {
      for (const save of [
        () => settings.scenarios.activate({ id: 1 }),
        () =>
          budget.updateItemsCountsAs({
            items: [{ id: 1, countsAs: "food" }],
          }),
        () =>
          growthModel.setGrowthChoice({
            retirementProfileId: 1,
            growthChoice: "custom",
          }),
      ])
        await expect(save()).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      write.release();
    }
    await write.done;
  });

  it("an import waits for a write, and keeps nothing half-written", async () => {
    const { exportBackup, importBackup } =
      await import("@/lib/db/backup/version-logic");
    const { upsertSetting } = await import("@/server/data/settings");
    const backup = await exportBackup(app.db);
    const write = await heldWrite((tx) =>
      upsertSetting(tx, "invented_before_import", 1),
    );
    const importing = importBackup(app.db, backup, adminCaller);
    importing.catch(() => {}); // awaited below
    try {
      await someoneWaits("advisory");
    } finally {
      write.release();
    }
    await write.done;
    await importing;
    const left = await admin.query(
      "SELECT 1 FROM app_settings WHERE key = 'invented_before_import'",
    );
    expect(left.rowCount).toBe(0);
  });

  it("a version, a backup and a command-line export started during a restore hold the restored rows, not none", async () => {
    const { db } = app;
    const { createVersion, exportBackup, restoreVersion } =
      await import("@/lib/db/backup/version-logic");
    const { readTablesPostgres } = await import("../../scripts/export-backup");
    await admin.query(
      "INSERT INTO people (name, date_of_birth) VALUES ('Invented Restored', '1980-01-01')",
    );
    const saved = await createVersion(db, {
      name: "to restore",
      type: "manual",
      createdBy: "test",
    });
    const peopleBefore = (await exportBackup(db)).tables["people"];

    const connect = async () => {
      const client = new pg.Client({
        connectionString: process.env.DATABASE_URL,
      });
      await client.connect();
      return client;
    };
    const blocker = await connect();
    const commandLine = await connect();
    try {
      // The restore locks its tables in order, so it stops at the last one, holding the rest.
      await blocker.query("BEGIN");
      await blocker.query(
        `LOCK TABLE "${VERSION_TABLE_NAMES.at(-1)!}" IN ACCESS SHARE MODE`,
      );
      const restoring = restoreVersion(db, saved.id, "Admin");
      restoring.catch(() => {}); // awaited below
      await someoneWaits("relation");
      const reading = Promise.all([
        createVersion(db, {
          name: "during a restore",
          type: "auto",
          createdBy: "test",
        }),
        exportBackup(db),
        readTablesPostgres(commandLine),
      ]);
      reading.catch(() => {}); // awaited below
      await someoneWaits("relation", 4);
      await blocker.query("COMMIT");
      await restoring;
      const [version, backup, exported] = await reading;
      const { data } = await one(
        "SELECT data FROM state_version_tables WHERE version_id = $1 AND table_name = 'people'",
        [version.id],
      );
      const names = (rows: unknown) =>
        (rows as { name: string }[]).map((r) => r.name);
      expect(names(peopleBefore)).toContain("Invented Restored");
      expect({
        version: names(data),
        backup: names(backup.tables["people"]),
        exported: names(exported["people"]),
      }).toEqual({
        version: names(peopleBefore),
        backup: names(peopleBefore),
        exported: names(peopleBefore),
      });
    } finally {
      await blocker.end();
      await commandLine.end();
    }
  });

  it("a single-statement save waits for a transaction merging into its row, and isn't lost", async () => {
    const { db, schema, lockedRow } = app;
    const { id } = await one(
      "INSERT INTO salary_profiles (name, salaries) VALUES ('Invented locks', '{}'::jsonb) RETURNING id",
    );
    const mine = eq(schema.salaryProfiles.id, Number(id));
    const merge = await heldWrite(async (tx) => {
      await lockedRow(tx, schema.salaryProfiles, Number(id));
      await tx
        .update(schema.salaryProfiles)
        .set({ salaries: { merged: true } as never })
        .where(mine);
    });
    // Awaited below: a drizzle query runs once it is awaited or chained.
    const single = db
      .update(schema.salaryProfiles)
      .set({ salaries: { single: true } as never })
      .where(mine)
      .then(() => undefined);
    try {
      await someoneWaits();
    } finally {
      merge.release();
    }
    await Promise.all([merge.done, single]);
    const after = await one(
      "SELECT salaries FROM salary_profiles WHERE id = $1",
      [id],
    );
    expect(after["salaries"]).toEqual({ single: true });
  });

  it("a contribution's delete waiting on a save of its Contribution Profile keeps that save", async () => {
    const { db, schema, lockedRow } = app;
    const { dropContributionActiveFields } =
      await import("@/server/data/delete-references");
    const root = (entries: object) => ({
      contributionAccounts: entries,
      deductions: {},
    });
    const { id } = await one(
      "INSERT INTO contribution_profiles (name, contribution_active_fields) VALUES ('Invented race', $1::jsonb) RETURNING id",
      [JSON.stringify(root({ 7: { contributionValue: "1" } }))],
    );
    let removal: Promise<void> | undefined;
    await db.transaction(async (tx) => {
      await lockedRow(tx, schema.contributionProfiles, Number(id));
      removal = db.transaction((other) =>
        dropContributionActiveFields(other, "contributionAccounts", 7),
      );
      // The delete reaches the held row before this save commits.
      await new Promise((r) => setTimeout(r, 200));
      await tx
        .update(schema.contributionProfiles)
        .set({
          contributionActiveFields: root({
            7: { contributionValue: "1" },
            8: { contributionValue: "2" },
          }) as never,
        })
        .where(eq(schema.contributionProfiles.id, Number(id)));
    });
    await removal;
    const after = await one(
      "SELECT contribution_active_fields AS f FROM contribution_profiles WHERE id = $1",
      [id],
    );
    expect(after.f).toEqual(root({ 8: { contributionValue: "2" } }));
  });

  it.each([
    ["a new profile", false],
    ["an existing profile it holds locked", true],
  ])(
    "a job delete racing a Salary Profile write (%s) neither deadlocks nor leaves an entry for the gone job",
    async (_, existing) => {
      const { db, schema, lockedRow } = app;
      const { refuseEntriesWithoutJobs } =
        await import("@/server/services/profiles/salary-entry-writes");
      const { deleteJobsAndEntries } =
        await import("@/server/data/delete-jobs");
      const { id: personId } = await one(
        "INSERT INTO people (name, date_of_birth) VALUES ('Invented Racer', '1980-01-01') RETURNING id",
      );
      const { id: jobId } = await one(
        "INSERT INTO jobs (person_id, employer_name, start_date) VALUES ($1, 'Invented Co', '2020-01-01') RETURNING id",
        [personId],
      );
      const key = String(jobId);
      const name = `Invented raced ${String(existing)}`;
      const { id: profileId } = await one(
        "INSERT INTO salary_profiles (name, salaries) VALUES ($1, '{}'::jsonb) RETURNING id",
        [existing ? name : `${name} (other)`],
      );
      let release!: () => void;
      const held = new Promise<void>((r) => (release = r));
      let locked!: () => void;
      const locking = new Promise<void>((r) => (locked = r));
      // As a writer does: the job is checked, then the profile's row is locked.
      const writer = db.transaction(async (tx) => {
        await refuseEntriesWithoutJobs(tx, [key]);
        if (existing)
          await lockedRow(tx, schema.salaryProfiles, Number(profileId));
        locked();
        await held;
        const salaries = { [key]: BLANK_SALARY_ENTRY } as never;
        if (existing)
          await tx
            .update(schema.salaryProfiles)
            .set({ salaries })
            .where(eq(schema.salaryProfiles.id, Number(profileId)));
        else await tx.insert(schema.salaryProfiles).values({ name, salaries });
      });
      await locking;
      const deleting = deleteJobsAndEntries(db, [Number(jobId)]);
      setTimeout(release, 50);
      await Promise.all([writer, deleting]);
      const after = await one(
        "SELECT salaries FROM salary_profiles WHERE name = $1",
        [name],
      );
      expect(after["salaries"]).toEqual({});
    },
  );

  it("overlapping entry removals on one Salary Profile each land", async () => {
    const salaries = Object.fromEntries(
      Array.from({ length: OVERLAPPING }, (_, i) => [
        String(1000 + i),
        BLANK_SALARY_ENTRY,
      ]),
    );
    const { id } = await one(
      "INSERT INTO salary_profiles (name, salaries) VALUES ('Invented overlap', $1::jsonb) RETURNING id",
      [JSON.stringify(salaries)],
    );
    await Promise.all(
      Object.keys(salaries).map((jobId) =>
        app.caller.salaryProfile.removeEntry({
          id: Number(id),
          jobId: Number(jobId),
        }),
      ),
    );
    const after = await one(
      "SELECT salaries FROM salary_profiles WHERE id = $1",
      [id],
    );
    expect(after["salaries"]).toEqual({});
  });

  it("overlapping column adds on one budget profile each land on the profile and every item", async () => {
    const profile = await app.caller.budget.createProfile({
      name: "Invented columns",
    });
    await Promise.all(
      Array.from({ length: OVERLAPPING }, (_, i) =>
        app.caller.budget.addColumn({
          label: `Column ${i}`,
          profileId: profile.id,
        }),
      ),
    );
    const labels = await one(
      "SELECT column_labels FROM budget_profiles WHERE id = $1",
      [profile.id],
    );
    expect(labels["column_labels"]).toHaveLength(OVERLAPPING + 1);
    const lengths = await admin.query<{ n: number }>(
      "SELECT DISTINCT jsonb_array_length(amounts) AS n FROM budget_items WHERE profile_id = $1",
      [profile.id],
    );
    expect(lengths.rows).toEqual([{ n: OVERLAPPING + 1 }]);
  });

  it("overlapping saves leave one emergency fund, with no goals inside it", async () => {
    const { savingsGoals } = app.caller.savings;
    const funds = await Promise.all(
      Array.from({ length: OVERLAPPING }, (_, i) =>
        savingsGoals.create({ name: `Invented fund ${i}` }),
      ),
    );
    const before = await savingsGoals.create({ name: "Invented first mark" });
    await savingsGoals.setEmergencyFund({ id: before.id });
    // Each fund is set while a goal is put inside it: one of the two is refused.
    const saves = await Promise.allSettled(
      funds.flatMap(({ id }, i) => [
        savingsGoals.setEmergencyFund({ id }),
        savingsGoals.create({ name: `Invented goal ${i}`, parentGoalId: id }),
      ]),
    );
    for (const s of saves)
      if (s.status === "rejected")
        expect(s.reason).toMatchObject({ code: "BAD_REQUEST" });
    const marked = await admin.query<{ goals: number }>(
      "SELECT (SELECT count(*)::int FROM savings_goals c WHERE c.parent_goal_id = f.id) AS goals FROM savings_goals f WHERE f.is_emergency_fund",
    );
    expect(marked.rows).toEqual([{ goals: 0 }]);
  });

  it("overlapping mapping adds and mapped-asset deletes on one service each land", async () => {
    const doomed = await Promise.all(
      Array.from({ length: OVERLAPPING }, async (_, i) =>
        Number(
          (
            await one(
              "INSERT INTO other_asset_items (name, year, value) VALUES ($1, 2024, '1') RETURNING id",
              [`Invented doomed ${i}`],
            )
          )["id"],
        ),
      ),
    );
    const mapped = doomed.map((id) => ({
      localId: `asset:${id}`,
      localName: `Invented doomed ${id}`,
      remoteAccountId: `remote-doomed-${id}`,
      syncDirection: "pull",
      assetId: id,
    }));
    await admin.query(
      "INSERT INTO api_connections (service, config, account_mappings) VALUES ('ynab', '{}', $1::jsonb)",
      [JSON.stringify(mapped)],
    );
    const added = Array.from(
      { length: OVERLAPPING },
      (_, i) => `Invented added ${i}`,
    );
    await Promise.all([
      ...added.map((assetName, i) =>
        app.caller.sync.createAssetAndMap({
          service: "ynab",
          assetName,
          balance: 100,
          remoteAccountId: `remote-added-${i}`,
        }),
      ),
      ...doomed.map((id) => app.caller.assets.deleteOtherAsset({ id })),
    ]);
    const after = await one(
      "SELECT account_mappings FROM api_connections WHERE service = 'ynab'",
    );
    expect(after["account_mappings"]).toHaveLength(OVERLAPPING);
    expect(after["account_mappings"]).toEqual(
      expect.arrayContaining(
        added.map((localName) => expect.objectContaining({ localName })),
      ),
    );
  });

  it.each([
    ["restore", true],
    ["import", false],
  ])(
    "a %s waiting on an Admin group's save keeps the save",
    async (_, restoring) => {
      const { createVersion, exportBackup, importBackup, restoreVersion } =
        await import("@/lib/db/backup/version-logic");
      const { db } = app;
      await admin.query(
        "DELETE FROM app_settings WHERE key = 'rbac_admin_group'",
      );
      await admin.query(
        "INSERT INTO app_settings (key, value) VALUES ('rbac_admin_group', '\"before\"'::jsonb)",
      );
      const version = await createVersion(db, {
        name: "before",
        type: "manual",
        createdBy: "test",
      });
      const backup = await exportBackup(db);

      await admin.query("BEGIN");
      await admin.query(
        "UPDATE app_settings SET value = '\"edited\"'::jsonb WHERE key = 'rbac_admin_group'",
      );
      const writer = Number((await one("SELECT pg_backend_pid() AS pid")).pid);
      const replacing = restoring
        ? restoreVersion(db, version.id, "Admin")
        : importBackup(db, backup, "Admin");
      replacing.catch(() => {}); // awaited below; a failed wait mustn't leave it unhandled
      const watcher = new pg.Client({
        connectionString: process.env.DATABASE_URL,
      });
      await watcher.connect();
      try {
        // Commit only once the restore or import waits on the edit's lock.
        const deadline = Date.now() + 10_000;
        for (;;) {
          const waiting = await watcher.query(
            "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> $1",
            [writer],
          );
          if (waiting.rowCount) break;
          if (Date.now() > deadline)
            throw new Error("the restore never waited on the edit");
          await new Promise((r) => setTimeout(r, 20));
        }
      } finally {
        await watcher.end();
        await admin.query("COMMIT");
      }
      await replacing;
      const after = await one(
        "SELECT value FROM app_settings WHERE key = 'rbac_admin_group'",
      );
      expect(after["value"]).toBe("edited");
    },
  );

  it("a profile's delete waits on a save making it active, then refuses", async () => {
    const { db, schema } = app;
    const { upsertSetting } = await import("@/server/data/settings");
    const { SK_ACTIVE_SALARY_PROFILE_ID } =
      await import("@/lib/constants/settings-keys");
    const [picked] = await db
      .insert(schema.salaryProfiles)
      .values([
        { name: "Invented pick", salaries: {} },
        { name: "Invented other", salaries: {} },
      ])
      .returning();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let chosen!: () => void;
    const choosing = new Promise<void>((r) => (chosen = r));
    const activating = db.transaction(async (tx) => {
      await upsertSetting(tx, SK_ACTIVE_SALARY_PROFILE_ID, picked!.id);
      chosen();
      await held;
    });
    await choosing;
    const deleting = app.caller.salaryProfile.delete({ id: picked!.id });
    deleting.catch(() => {}); // awaited below; a failed wait mustn't leave it unhandled
    try {
      const deadline = Date.now() + 10_000;
      for (;;) {
        const waiting = await admin.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
        );
        if (waiting.rowCount) break;
        if (Date.now() > deadline)
          throw new Error("the delete never waited on the save");
        await new Promise((r) => setTimeout(r, 20));
      }
    } finally {
      release();
    }
    await activating;
    await expect(deleting).rejects.toThrow(/active/i);
  });

  it("a finalized year's edit carried into a later year waits on that year's rebuild, and neither change is lost", async () => {
    const { db, schema } = app;
    const { captureYearRollups, syncYearRollups } =
      await import("@/server/services/performance/performance-rollups");
    const [created] = await db
      .insert(schema.performanceAccounts)
      .values({
        institution: "Invented carry",
        accountType: "brokerage",
        accountLabel: "Invented carry B",
        ownershipType: "individual",
        parentCategory: "Portfolio",
      })
      .returning({ id: schema.performanceAccounts.id });
    const [open] = await db
      .insert(schema.accountPerformance)
      .values({
        year: 2031,
        institution: "Invented carry",
        accountLabel: "Invented carry B",
        parentCategory: "Portfolio",
        performanceAccountId: created!.id,
        beginningBalance: "1100",
        totalContributions: "0",
        yearlyGainLoss: "0",
        endingBalance: "1100",
      })
      .returning({ id: schema.accountPerformance.id });
    const lifetimes = {
      lifetimeGains: "100",
      lifetimeContributions: "0",
      lifetimeMatch: "0",
    };
    for (const category of ["Brokerage", "Portfolio"])
      await db.insert(schema.annualPerformance).values([
        {
          year: 2030,
          category,
          beginningBalance: "1000",
          totalContributions: "0",
          yearlyGainLoss: "100",
          endingBalance: "1100",
          ...lifetimes,
          isFinalized: true,
        },
        {
          year: 2031,
          category,
          beginningBalance: "1100",
          totalContributions: "0",
          yearlyGainLoss: "0",
          endingBalance: "1100",
          ...lifetimes,
          isCurrentYear: true,
        },
      ]);

    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let read!: () => void;
    const reading = new Promise<void>((r) => (read = r));
    // 2031's rebuild after an account edit there (+50 gain): it reads 2030's
    // lifetimes, then waits here before its first rollup write.
    const rebuilding = db.transaction(async (tx) => {
      const before = await captureYearRollups(tx, 2031);
      await tx
        .update(schema.accountPerformance)
        .set({ yearlyGainLoss: "50", endingBalance: "1150" })
        .where(eq(schema.accountPerformance.id, open!.id));
      const paused = new Proxy(tx, {
        get(target, key, receiver) {
          if (key !== "update") return Reflect.get(target, key, receiver);
          return (table: typeof schema.annualPerformance) => ({
            set: (values: Partial<typeof table.$inferInsert>) => ({
              where: async (where: ReturnType<typeof eq>) => {
                read();
                await held;
                return target.update(table).set(values).where(where);
              },
            }),
          });
        },
      });
      await syncYearRollups(paused, before);
    });
    rebuilding.catch(() => {}); // awaited below
    await reading;
    // An edit to finalized 2030's Brokerage row (+30 gain), carried into
    // 2031's lifetimes.
    const { id: finalizedRow } = await one(
      "SELECT id FROM annual_performance WHERE year = 2030 AND category = 'Brokerage'",
    );
    let ended = false;
    const editing = app.caller.performance
      .updateAnnual({
        id: Number(finalizedRow),
        yearlyGainLoss: "130",
        endingBalance: "1130",
      })
      .finally(() => (ended = true));
    editing.catch(() => {}); // awaited below
    try {
      // The rebuild goes on once the edit has ended or waits on the household's lock.
      const deadline = Date.now() + 10_000;
      for (;;) {
        const waiting = await admin.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event = 'advisory' AND query LIKE '%pg_advisory_xact_lock%'",
        );
        if (ended || waiting.rowCount) break;
        if (Date.now() > deadline)
          throw new Error("the edit neither ended nor waited on the lock");
        await new Promise((r) => setTimeout(r, 20));
      }
    } finally {
      release();
    }
    await Promise.all([rebuilding, editing]);
    // 2030's lifetime 130, then 2031's 50.
    for (const category of ["Brokerage", "Portfolio"])
      expect(
        await one(
          "SELECT lifetime_gains FROM annual_performance WHERE year = 2031 AND category = $1",
          [category],
        ),
      ).toEqual({ lifetime_gains: "180.00" });
  });
});
