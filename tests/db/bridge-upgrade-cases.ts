/**
 * Which databases this version opens, through the real migrator's schema step
 * on either database: a new one, and one from v0.12.8 with every row kept.
 * Every other is refused before a backup or a change. The table of records is
 * install-state.test.ts; here the database itself is shown untouched.
 */
import { beforeEach, describe, expect, it } from "vitest";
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
  /** The files in the backup folder. */
  backups(): string[];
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

    it("v0.12.8's, every row kept; a second start changes nothing", async () => {
      await db.buildBridge();
      const before = await household();
      expect(before["people"]).toHaveLength(2);
      await db.migrate();
      expect(await household()).toEqual(before);
      const recorded = await record();
      const backups = db.backups();
      await db.migrate();
      expect([await household(), await record()]).toEqual([before, recorded]);
      expect(db.backups()).toEqual(backups);
    });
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
      await db.exec(
        `INSERT INTO ${db.migrationsTable} (hash, created_at) VALUES ('unknown', 1)`,
      );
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
  });
}
