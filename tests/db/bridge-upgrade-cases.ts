/**
 * Which databases this version opens, through the real migrator's schema step
 * on either database: a new one, and one from v0.12.8 with every row kept.
 * Every other is refused before a backup or a change. The table of records is
 * install-state.test.ts; here the database itself is shown untouched.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { BRIDGE_TAG } from "@/lib/db/migrate/bridge-line";
import { UpgradePathError } from "../../db-migrate";

type Row = Record<string, unknown>;

/** One database under test. */
export type BridgeDatabase = {
  /** Where the migrator records what it ran. */
  readonly migrationsTable: string;
  /** v0.12.8's migrations by hash, oldest first. */
  readonly bridge: ReadonlySet<string>;
  /** An empty database and no backup. */
  reset(): Promise<void>;
  /** v0.12.8's database with the made-up household, in the empty one. */
  buildBridge(): Promise<void>;
  exec(sql: string): Promise<void>;
  rows(sql: string): Promise<Row[]>;
  /** Every table of the app, by name. */
  tables(): Promise<string[]>;
  /** The migrator's schema step. */
  migrate(): Promise<void>;
  /** Every column, foreign key and index, one line each, sorted: equal lines, equal tables. */
  schema(): Promise<string[]>;
  /** Deletes every row of every table but `kept`. */
  empty(kept: readonly string[]): Promise<void>;
  /** The files in the backup folder. */
  backups(): string[];
  clearBackups(): void;
  /** The label of a backup's schema: a file's own, or a copied database's newest migration. */
  backupLabel(file: string): string;
};

/** How many of v0.12.8's migrations v0.12.7 has. */
const V0127 = 21;

export function bridgeUpgradeCases(db: BridgeDatabase): void {
  const record = () =>
    db.rows(`SELECT hash, created_at FROM ${db.migrationsTable} ORDER BY id`);

  /** Every row of every table, but the upgrade banner's own setting. */
  async function household(): Promise<Record<string, Row[]>> {
    const all: Record<string, Row[]> = {};
    for (const table of await db.tables())
      all[table] = (await db.rows(`SELECT * FROM "${table}"`))
        .filter((r) => r["key"] !== "pre_upgrade_backup")
        .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    return all;
  }

  /** `before` as this version keeps it: without the stored account name it drops. */
  const upgraded = (before: Record<string, Row[]>) => ({
    ...before,
    performance_accounts: before["performance_accounts"]!.map((r) =>
      Object.fromEntries(
        Object.entries(r).filter(([column]) => column !== "account_label"),
      ),
    ),
  });

  const addUnknown = () =>
    db.exec(
      `INSERT INTO ${db.migrationsTable} (hash, created_at) VALUES ('unknown', 1)`,
    );

  async function refused(): Promise<string> {
    const before = [await household(), await record()];
    const error = await db.migrate().then(
      () => null,
      (err: unknown) => err,
    );
    expect(error).toBeInstanceOf(UpgradePathError);
    expect([await household(), await record()]).toEqual(before);
    expect(db.backups()).toEqual([]);
    return (error as Error).message;
  }

  beforeEach(() => db.reset());

  describe("databases it opens", () => {
    it("a new one, with no backup; a second start changes nothing", async () => {
      await db.migrate();
      const first = [await household(), await record()];
      expect(db.backups()).toEqual([]);
      await db.migrate();
      expect([await household(), await record()]).toEqual(first);
    });

    it("v0.12.8's, every row kept, after one backup; a second start changes nothing", async () => {
      await db.buildBridge();
      const before = await household();
      expect(before["people"]).toHaveLength(2);
      expect(before["performance_accounts"]![0]).toHaveProperty(
        "account_label",
      );
      await db.migrate();
      const after = upgraded(before);
      expect(await household()).toEqual(after);
      const recorded = await record();
      const backups = db.backups();
      expect(backups.map(db.backupLabel)).toEqual([BRIDGE_TAG]);
      await db.migrate();
      expect([await household(), await record()]).toEqual([after, recorded]);
      expect(db.backups()).toEqual(backups);
    });

    it("v0.12.8's, ending with a new one's record, columns, keys and indexes", async () => {
      await db.migrate();
      const fresh = [await db.schema(), await record()];
      await db.reset();
      await db.buildBridge();
      await db.migrate();
      expect([await db.schema(), await record()]).toEqual(fresh);
    });

    it("v0.12.8's with nobody set up yet: its profiles stay the only ones", async () => {
      await db.buildBridge();
      await db.empty(["salary_profiles", "contribution_profiles"]);
      const before = await household();
      expect(before["people"]).toEqual([]);
      expect(before["salary_profiles"]).not.toEqual([]);
      await db.migrate();
      expect(await household()).toEqual(upgraded(before));
    });
  });

  it("a migration that fails leaves v0.12.8's database and record as they were", async () => {
    await db.buildBridge();
    // Neither database drops a column that a view reads.
    await db.exec(
      "CREATE VIEW hand_made AS SELECT account_label FROM performance_accounts",
    );
    const before = [await household(), await record(), await db.schema()];
    await expect(db.migrate()).rejects.toThrow(/hand_made|account_label/);
    expect([await household(), await record(), await db.schema()]).toEqual(
      before,
    );
  });

  describe("databases it refuses, untouched and with no backup", () => {
    beforeEach(() => db.buildBridge());

    const notThroughBridge =
      /^This database hasn't been through Ledgr v0\.12\.8\./;
    const keepFirst = (n: number) =>
      db.exec(
        `DELETE FROM ${db.migrationsTable} WHERE hash NOT IN (${[...db.bridge]
          .slice(0, n)
          .map((h) => `'${h}'`)
          .join(", ")})`,
      );

    it("v0.12.7's", async () => {
      await keepFirst(V0127);
      expect(await record()).toHaveLength(V0127);
      expect(await refused()).toMatch(notThroughBridge);
    });

    it("one that recorded every v0.12.8 migration but the mark", async () => {
      await keepFirst(db.bridge.size - 1);
      expect(await refused()).toMatch(notThroughBridge);
    });

    it("one from a version it doesn't know", async () => {
      await db.exec(`DELETE FROM ${db.migrationsTable}`);
      await db.exec(
        `INSERT INTO ${db.migrationsTable} (hash, created_at) VALUES ('unknown', 1)`,
      );
      expect(await refused()).toMatch(notThroughBridge);
    });

    it("v0.12.8's with one more migration that it doesn't know", async () => {
      await addUnknown();
      expect(await refused()).toMatch(notThroughBridge);
    });

    it("one whose record is damaged: an entry changed", async () => {
      await db.exec(
        `UPDATE ${db.migrationsTable} SET hash = 'damaged' WHERE id = 5`,
      );
      expect(await refused()).toMatch(notThroughBridge);
    });

    it("one whose record is lost", async () => {
      await db.exec(`DELETE FROM ${db.migrationsTable}`);
      expect(await refused()).toMatch(notThroughBridge);
    });

    it("one missing a column or a table, named", async () => {
      await db.exec("ALTER TABLE people DROP COLUMN medicare_part_d");
      await db.exec("DROP TABLE historical_notes");
      expect(await refused()).toMatch(
        /^This database is missing something every Ledgr v0\.12\.8 database has: (historical_notes, people\.medicare_part_d|people\.medicare_part_d, historical_notes)\. Restore a backup/,
      );
    });
  });

  describe("this version's databases it refuses, untouched and with no backup", () => {
    beforeEach(async () => {
      await db.buildBridge();
      await db.migrate();
      db.clearBackups();
    });

    it("one a newer version upgraded", async () => {
      await addUnknown();
      expect(await refused()).toMatch(
        /^This database was upgraded by a newer Ledgr\./,
      );
    });

    it("one whose record holds v0.12.8's migrations too", async () => {
      await db.exec(
        `INSERT INTO ${db.migrationsTable} (hash, created_at) VALUES ('${[...db.bridge][0]}', 1)`,
      );
      expect(await refused()).toMatch(
        /^This database's record mixes two versions of Ledgr\./,
      );
    });

    it("one whose record is lost", async () => {
      await db.exec(`DELETE FROM ${db.migrationsTable}`);
      expect(await refused()).toMatch(
        /^This database hasn't been through Ledgr v0\.12\.8\./,
      );
    });
  });
}
