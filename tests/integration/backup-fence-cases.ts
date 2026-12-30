/**
 * What a backup import or version restore keeps from today, shared by the SQLite and
 * PostgreSQL files: who can sign in (local admins, Authentik group names), always; and for a
 * file someone who wasn't an admin exported before v0.12.7 (`householdOnly`), the credentials
 * and chat settings it left out. Everything else comes from the backup. Each file supplies
 * `fresh()`.
 *
 * Imports only types from the app: the PostgreSQL file must point
 * DATABASE_URL at its database before the db module is first imported.
 */
import { it, expect } from "vitest";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as Schema from "@/lib/db/schema";
import { admin } from "../fixtures/restore-callers";

type Db = NodePgDatabase<typeof Schema>;

export interface FenceDb {
  db: Db;
  done: () => Promise<void> | void;
}

/** A whole second, so SQLite's seconds column gives it back unchanged. */
const at = (iso: string) => new Date(iso);

async function app() {
  const schema = await import("@/lib/db/schema");
  const versions = await import("@/lib/db/backup/version-logic");
  return { schema, ...versions };
}

/** A backup as PostgreSQL exports it: on SQLite, each JSON column's text
 *  parsed to its value, as the restore ladder reads a PostgreSQL source. */
export async function asPostgresMade<
  B extends { tables: Record<string, unknown[]> },
>(backup: B): Promise<B & { sourceDialect: "postgres" }> {
  const { isPostgres } = await import("@/lib/db/dialect");
  const { schemaColumnsOfType } =
    await import("@/lib/db/backup/schema-columns");
  const json = schemaColumnsOfType((type) => type === "jsonb");
  const parsed = (rows: unknown[], table: string) => {
    const columns = isPostgres() ? [] : (json.get(table) ?? []);
    return rows.map((r) => {
      const row = { ...(r as Record<string, unknown>) };
      for (const { name } of columns)
        if (typeof row[name] === "string") row[name] = JSON.parse(row[name]);
      return row;
    });
  };
  const tables = Object.fromEntries(
    Object.entries(backup.tables).map(([t, rows]) => [t, parsed(rows, t)]),
  );
  return { ...backup, sourceDialect: "postgres", tables };
}

/** A backup as SQLite exports it, whatever this suite's dialect: on
 *  PostgreSQL each jsonb value becomes JSON text, as a SQLite export holds it. */
async function asSqliteMade<B extends { tables: Record<string, unknown[]> }>(
  db: Db,
  backup: B,
): Promise<B & { sourceDialect: "sqlite" }> {
  const { rowsInSourceForm } = await import("@/lib/db/backup/restored-values");
  const tables: Record<string, unknown[]> = {};
  for (const [name, rows] of Object.entries(backup.tables))
    tables[name] = await rowsInSourceForm(
      db,
      name,
      rows as Record<string, unknown>[],
      "sqlite",
    );
  return { ...backup, sourceDialect: "sqlite" as const, tables };
}

/** An export of `db`, as the file holds it. */
async function exported(db: Db) {
  const { exportBackup } = await app();
  return JSON.parse(JSON.stringify(await exportBackup(db)));
}

/** The same export as a non-admin's before v0.12.7: no logins, access or chat settings, and
 *  each connection's links without its credentials. */
async function exportedByNonAdmin(db: Db) {
  const backup = await exported(db);
  backup.householdOnly = true;
  backup.tables.app_settings = backup.tables.app_settings.filter(
    (r: { key: string }) => !/^(rbac|chat)_/.test(r.key),
  );
  for (const row of backup.tables.api_connections)
    for (const column of ["id", "config", "server_knowledge"])
      delete row[column];
  return backup;
}

/** An invented asset, budget profile and connection set for one household. */
async function household(
  db: Db,
  label: string,
  services: string[],
  lastSyncedAt: Date | null = null,
) {
  const { schema } = await app();
  const [asset] = await db
    .insert(schema.otherAssetItems)
    .values({ name: `${label} asset`, year: 2026, value: "1000.00" })
    .returning();
  const [profile] = await db
    .insert(schema.budgetProfiles)
    .values({ name: `${label} budget`, columnLabels: ["Standard"] })
    .returning();
  for (const service of services)
    await db.insert(schema.apiConnections).values({
      service,
      config: { accessToken: `${label}-token`, budgetId: "b-1" },
      accountMappings: [
        {
          localName: `${label} asset`,
          remoteAccountId: `${label}-remote`,
          syncDirection: "pull",
          assetId: asset!.id,
        },
      ],
      skippedCategoryIds: [`${label}-category`],
      linkedProfileId: profile!.id,
      linkedColumnIndex: 0,
      serverKnowledge: label.length,
      lastSyncedAt,
    });
}

/** Each connection's config encrypted, as every writer stores it: the
 *  restore's credentials step encrypts any other. */
async function encryptConfigs(db: Db) {
  const { schema } = await app();
  const { encryptJson } = await import("@/lib/crypto");
  for (const c of await db.select().from(schema.apiConnections))
    await db
      .update(schema.apiConnections)
      // The column's type is the decrypted config; it stores the envelope.
      .set({ config: encryptJson(c.config) as never })
      .where(eq(schema.apiConnections.id, c.id));
}

async function connections(db: Db) {
  const { schema } = await app();
  const rows = await db.select().from(schema.apiConnections);
  return rows.sort((a, b) => a.service.localeCompare(b.service));
}

/** Every mapped asset and linked profile names a row that exists, by label. */
async function linkTargets(db: Db) {
  const { schema } = await app();
  const assets = await db.select().from(schema.otherAssetItems);
  const profiles = await db.select().from(schema.budgetProfiles);
  return (await connections(db)).map((c) => ({
    service: c.service,
    assets: (c.accountMappings ?? []).map(
      (m) => assets.find((a) => a.id === m.assetId)?.name ?? "missing",
    ),
    profile:
      c.linkedProfileId == null
        ? null
        : (profiles.find((p) => p.id === c.linkedProfileId)?.name ?? "missing"),
  }));
}

/** Who can sign in (one local admin, and Authentik group names, one of them an older
 *  version's), plus a household and a chat setting, for one household. */
async function signIns(db: Db, label: string) {
  const { schema } = await app();
  await db.delete(schema.localAdmins);
  await db.insert(schema.localAdmins).values({
    email: `${label}@example.test`,
    passwordHash: `${label}-hash`,
    name: label,
  });
  for (const [key, value] of [
    ["rbac_admin_group", `${label}-admins`],
    ["rbac_group_budget", `${label}-budget`],
    ["chat_enabled", label === "theirs"],
    ["access_test_household_note", label],
  ] as const) {
    await db.delete(schema.appSettings).where(eq(schema.appSettings.key, key));
    await db.insert(schema.appSettings).values({ key, value });
  }
}

async function now(db: Db) {
  const { schema } = await app();
  const admins = await db.select().from(schema.localAdmins);
  const settings = await db.select().from(schema.appSettings);
  const value = (key: string) => settings.find((s) => s.key === key)?.value;
  return {
    admins: admins.map((a) => a.email).sort(),
    adminGroup: value("rbac_admin_group"),
    olderGroup: value("rbac_group_budget"),
    chatOn: value("chat_enabled"),
    householdNote: value("access_test_household_note"),
  };
}

/** Today's sign-ins with the backup's settings. */
const OURS_WITH_THEIR_DATA = {
  admins: ["ours@example.test"],
  adminGroup: "ours-admins",
  olderGroup: "ours-budget",
  chatOn: true,
  householdNote: "theirs",
};

export function backupFenceCases(fresh: () => Promise<FenceDb>) {
  const withDb = async (run: (db: Db) => Promise<void>) => {
    const { db, done } = await fresh();
    try {
      await run(db);
    } finally {
      await done();
    }
  };

  it("a backup holds no local admin", () =>
    withDb(async (db) => {
      await signIns(db, "ours");
      const backup = await exported(db);
      expect(backup.tables).not.toHaveProperty("local_admins");
      expect(JSON.stringify(backup)).not.toContain("ours-hash");
    }));

  it.each(["PostgreSQL", "SQLite"])(
    "an import of a %s-made backup keeps who can sign in, and takes the rest, whatever sign-ins it holds",
    (made) =>
      withDb(async (db) => {
        const { importBackup } = await app();
        await signIns(db, "theirs");
        const full = await exported(db);
        // As a backup from before v0.12.7 holds it.
        full.tables.local_admins = [
          {
            id: 9,
            email: "theirs@example.test",
            password_hash: "h",
            name: "T",
          },
        ];
        const backup =
          made === "SQLite"
            ? await asSqliteMade(db, full)
            : await asPostgresMade(full);
        await signIns(db, "ours");
        await importBackup(db, backup, admin);
        expect(await now(db)).toEqual(OURS_WITH_THEIR_DATA);
      }),
  );

  it("a restore keeps who can sign in, and takes the rest", () =>
    withDb(async (db) => {
      const { createVersion, restoreVersion } = await app();
      await signIns(db, "theirs");
      const version = await createVersion(db, {
        name: "before",
        type: "manual",
        createdBy: "test",
      });
      await signIns(db, "ours");
      await restoreVersion(db, version.id, admin);
      expect(await now(db)).toEqual(OURS_WITH_THEIR_DATA);
    }));

  it("a backup's Admin group isn't taken by an install that names none", () =>
    withDb(async (db) => {
      const { schema, importBackup } = await app();
      await signIns(db, "theirs");
      const backup = await exported(db);
      await db.delete(schema.appSettings);
      await importBackup(db, backup, admin);
      expect(await now(db)).toMatchObject({
        adminGroup: undefined,
        householdNote: "theirs",
      });
    }));

  it("settings kept from today take fresh ids, so a backup from another install whose ids overlap still imports", () =>
    withDb(async (db) => {
      const { schema, importBackup } = await app();
      await signIns(db, "ours");
      const backup = await exported(db);
      // The other install's settings reuse today's access rows' ids.
      const ids = (await db.select().from(schema.appSettings))
        .filter((r) => r.key.startsWith("rbac_"))
        .map((r) => r.id);
      backup.tables.app_settings = ids.map((id: number, i: number) => ({
        ...backup.tables.app_settings.find(
          (r: { key: string }) => r.key === "access_test_household_note",
        ),
        id,
        key: `other_install_${i}`,
      }));
      await importBackup(db, backup, admin);
      expect(await now(db)).toMatchObject({
        adminGroup: "ours-admins",
        olderGroup: "ours-budget",
      });
    }));

  it("a restore gives back each owner's link to a shared account, and an older link without an owner as it was", () =>
    withDb(async (db) => {
      const { schema, createVersion, restoreVersion } = await app();
      const people = await db
        .insert(schema.people)
        .values([
          { name: "Alex", dateOfBirth: "1980-01-01", isPrimaryUser: true },
          { name: "Sam", dateOfBirth: "1982-01-01" },
        ])
        .returning();
      const [shared] = await db
        .insert(schema.performanceAccounts)
        .values({
          institution: "Acme",
          accountType: "ira",
          accountLabel: "Shared IRA",
          ownershipType: "joint",
          parentCategory: "Retirement",
        })
        .returning();
      const link = (name: string) => ({
        localName: `${name} IRA (Acme)`,
        remoteAccountId: `remote-${name}`,
        syncDirection: "push" as const,
        performanceAccountId: shared!.id,
      });
      const byOwner = people.map((p) => ({
        ...link(p.name),
        ownerPersonId: p.id,
      }));
      const byName = people.map((p) => link(p.name));
      await household(db, "Shared", ["ynab", "actual"]);
      const save = (accountMappings: typeof byName) =>
        db.update(schema.apiConnections).set({ accountMappings });
      const saved = async () =>
        (await connections(db)).map((c) => c.accountMappings);

      for (const links of [byOwner, byName]) {
        await save(links);
        const version = await createVersion(db, {
          name: "before",
          type: "manual",
          createdBy: "test",
        });
        await save([]);
        await restoreVersion(db, version.id, admin);
        expect(await saved()).toStrictEqual([links, links]);
      }
    }));

  it("a setting an older import stored unquoted reads as its string, so a PostgreSQL-made backup still imports and writes it back quoted (SQLite)", () =>
    withDb(async (db) => {
      const { isPostgres } = await import("@/lib/db/dialect");
      if (isPostgres()) return; // jsonb can't hold unquoted text
      const { sql } = await import("drizzle-orm");
      const { execRaw } = await import("@/lib/db/compat");
      const { importBackup } = await app();
      await signIns(db, "theirs");
      const backup = await asPostgresMade(await exported(db));
      await signIns(db, "ours");
      await execRaw(
        db,
        sql`UPDATE app_settings SET value = 'ours-admins' WHERE key = 'rbac_admin_group'`,
      );
      await importBackup(db, backup, admin);
      expect((await now(db)).adminGroup).toBe("ours-admins");
    }));

  it("an import takes the backup's connections whole", () =>
    withDb(async (db) => {
      const { schema, importBackup } = await app();
      await household(
        db,
        "Theirs",
        ["ynab", "sec"],
        at("2026-02-01T08:00:00Z"),
      );
      await encryptConfigs(db);
      const backup = await exported(db);
      const theirs = await connections(db);
      await db.delete(schema.apiConnections);
      await household(db, "Ours", ["ynab", "actual"]);

      await importBackup(db, backup, admin);
      expect(await connections(db)).toEqual(theirs);
    }));

  it("a restore brings the version's connections back whole", () =>
    withDb(async (db) => {
      const { schema, createVersion, restoreVersion } = await app();
      await household(
        db,
        "Kept",
        ["ynab", "actual"],
        at("2026-03-01T12:00:00Z"),
      );
      await encryptConfigs(db);
      const atVersion = await connections(db);
      const version = await createVersion(db, {
        name: "before",
        type: "manual",
        createdBy: "test",
      });
      await db.delete(schema.apiConnections);
      await household(db, "Later", ["ynab"]);

      await restoreVersion(db, version.id, admin);
      expect(await connections(db)).toEqual(atVersion);
    }));

  it.each(["PostgreSQL", "SQLite"])(
    "a %s-made file a non-admin exported before v0.12.7 keeps today's credentials and chat settings, and takes its own links",
    (made) =>
      withDb(async (db) => {
        const { schema, importBackup } = await app();
        await signIns(db, "theirs");
        await household(
          db,
          "Theirs",
          ["ynab", "sec"],
          at("2026-02-01T08:00:00Z"),
        );
        const file = await exportedByNonAdmin(db);
        const backup =
          made === "SQLite"
            ? await asSqliteMade(db, file)
            : await asPostgresMade(file);

        // Today: our own rows and credentials; sec isn't connected here.
        await signIns(db, "ours");
        await db.delete(schema.apiConnections);
        await household(
          db,
          "Ours",
          ["ynab", "actual"],
          at("2026-11-01T08:00:00Z"),
        );

        await importBackup(db, backup, admin);
        // The chat stays off: the file can't turn it back on.
        expect(await now(db)).toEqual({
          ...OURS_WITH_THEIR_DATA,
          chatOn: false,
        });
        const [actual, ynab, ...others] = await connections(db);
        expect(others).toEqual([]);
        const credentials = {
          config: { accessToken: "Ours-token", budgetId: "b-1" },
          serverKnowledge: "Ours".length,
        };
        // ynab takes the file's links; actual, absent from it, has none.
        expect(await linkTargets(db)).toEqual([
          { service: "actual", assets: [], profile: null },
          {
            service: "ynab",
            assets: ["Theirs asset"],
            profile: "Theirs budget",
          },
        ]);
        expect(ynab).toMatchObject({
          ...credentials,
          skippedCategoryIds: ["Theirs-category"],
          linkedColumnIndex: 0,
          lastSyncedAt: at("2026-02-01T08:00:00Z"),
        });
        expect(actual).toMatchObject({
          ...credentials,
          accountMappings: null,
          skippedCategoryIds: null,
          linkedColumnIndex: null,
          lastSyncedAt: null,
        });
      }),
  );

  it("a backup can't offer the first admin while someone can sign in", () =>
    withDb(async (db) => {
      const { schema, importBackup } = await app();
      const { firstRunState } = await import("@/server/data/first-run");
      await db.delete(schema.localAdmins);
      const backup = await exported(db);
      await signIns(db, "ours");
      await importBackup(db, backup, admin);
      expect(await firstRunState(db as never)).toEqual({ adminNeeded: false });
    }));

  it("an import's restoredTables counts the tables it takes from the backup", () =>
    withDb(async (db) => {
      const { importBackup } = await app();
      const { VERSION_TABLE_NAMES } =
        await import("@/lib/db/backup/version-tables");
      const backup = await exported(db);
      const whole = await importBackup(db, backup, admin);
      expect(whole.restoredTables).toBe(VERSION_TABLE_NAMES.length);
      // A backup lacking a table doesn't count it.
      delete backup.tables.securities;
      const partial = await importBackup(db, backup, admin);
      expect(partial.restoredTables).toBe(whole.restoredTables - 1);
    }));
}
