/**
 * A replayed SQLite table recreate drops only what its own journal entry
 * drops. Through the real migrator (runSQLite), on a journal with an
 * invented recreate of `holding_observations` and a later tag that adds a
 * column to it (the shipped journal never recreates that table):
 * - replayed from before the recreate it runs and drops its own column;
 *   from past it the table is untouched; every other value is kept;
 * - a column no snapshot knows (a newer release's, or a hand edit) is kept
 *   with its value from past the recreate, with a warning, and refuses the
 *   replay from provably before it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Database from "better-sqlite3";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import {
  refuseUnknownColumnSkip,
  runSQLite,
  type RecreateShape,
} from "../../db-migrate";
import { addInventedTag, withoutColumn } from "./invented-tag";
import { linkMigratorData } from "./migrator-data";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const TABLE = "holding_observations";
const DROPPED = "avg_cost_per_share";
const ADDED = "invented_later";
const RECREATE_TAG = "9998_invented_recreate";
const ADD_TAG = "9999_invented_add";

let dir: string;
const env = { ...process.env };

const journal = () =>
  JSON.parse(
    fs.readFileSync(path.join(FOLDER, "meta", "_journal.json"), "utf8"),
  ) as { entries: { idx: number; tag: string }[] };
const hashes = () =>
  journal().entries.map((e) =>
    crypto
      .createHash("sha256")
      .update(fs.readFileSync(path.join(FOLDER, `${e.tag}.sql`), "utf8"))
      .digest("hex"),
  );

/** The recreate as drizzle-kit writes one: the table without `DROPPED`,
 *  its rows copied, and its indexes again. */
function recreateSql(): string {
  const db = new Database(process.env.SQLITE_PATH!);
  const create = (
    db
      .prepare(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
      )
      .get(TABLE) as { sql: string }
  ).sql;
  const indexes = (
    db
      .prepare(
        "SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL",
      )
      .all(TABLE) as { sql: string }[]
  ).map((r) => r.sql);
  const kept = (
    db.prepare(`PRAGMA table_info("${TABLE}")`).all() as { name: string }[]
  )
    .map((c) => `\`${c.name}\``)
    .filter((c) => c !== `\`${DROPPED}\``)
    .join(", ");
  db.close();
  const lines = create.split("\n").filter((l) => !l.includes(`\`${DROPPED}\``));
  return [
    lines
      .join("\n")
      .replace(
        /^CREATE TABLE [`"]?holding_observations[`"]?/,
        () => `CREATE TABLE \`__new_${TABLE}\``,
      ),
    `INSERT INTO \`__new_${TABLE}\` (${kept}) SELECT ${kept} FROM \`${TABLE}\`;`,
    `DROP TABLE \`${TABLE}\`;`,
    `ALTER TABLE \`__new_${TABLE}\` RENAME TO \`${TABLE}\`;`,
    ...indexes,
  ].join("\n--> statement-breakpoint\n");
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-replay-recreate-"));
  fs.cpSync(path.join(REPO, FOLDER), path.join(dir, FOLDER), {
    recursive: true,
  });
  linkMigratorData(REPO, dir);
  process.env.SQLITE_PATH = path.join(dir, "ledgr.db");
  process.env.LEDGR_BACKUP_DIR = path.join(dir, "backups");
  delete process.env.LEDGR_SKIP_PREMIGRATION_BACKUP;
  process.chdir(dir);
  runSQLite();
});
afterEach(() => {
  process.chdir(REPO);
  process.env = { ...env };
  fs.rmSync(dir, { recursive: true, force: true });
});

const HOLDING = {
  id: 1,
  shares: "12.50000000",
  source: "simplefin",
  as_of: "2026-10-30",
};

/** The two invented tags, the install at the entry named, one holding in
 *  it, and a record that forces a replay: one hash doesn't match. */
function installAt(at: "before" | "recreate" | "latest", handColumn = false) {
  const shipped = journal().entries.length;
  addInventedTag(
    FOLDER,
    recreateSql(),
    withoutColumn(TABLE, DROPPED),
    RECREATE_TAG,
  );
  if (at === "recreate") runSQLite();
  addInventedTag(
    FOLDER,
    `ALTER TABLE \`${TABLE}\` ADD \`${ADDED}\` text;`,
    (tables) => {
      for (const t of Object.values(tables))
        if (t.name === TABLE)
          t.columns[ADDED] = {
            name: ADDED,
            type: "text",
            primaryKey: false,
            notNull: false,
            autoincrement: false,
          };
    },
    ADD_TAG,
  );
  if (at === "latest") runSQLite();
  const db = new Database(process.env.SQLITE_PATH!);
  db.exec(`
    INSERT INTO simplefin_accounts (id, external_account_id, org_name, account_name, last_balance)
      VALUES (3, 'ACT-INVENTED', 'Example Brokerage', 'Example IRA', '1000');
    INSERT INTO securities (id, name, kind) VALUES (7, 'Example Fund', 'fund');
    INSERT INTO ${TABLE} (id, simplefin_account_id, security_id, as_of, shares, source)
      VALUES (1, 3, 7, '${HOLDING.as_of}', '${HOLDING.shares}', '${HOLDING.source}');
  `);
  if (at === "before") db.exec(`UPDATE ${TABLE} SET ${DROPPED} = '80.00'`);
  if (at === "latest") db.exec(`UPDATE ${TABLE} SET ${ADDED} = 'kept'`);
  if (handColumn)
    db.exec(
      `ALTER TABLE ${TABLE} ADD COLUMN hand_col TEXT; UPDATE ${TABLE} SET hand_col = 'KEEP-ME';`,
    );
  db.prepare(
    "INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('an-edited-tag', 1)",
  ).run();
  // As many rows as entries, the last ones not this journal's.
  db.prepare(
    "DELETE FROM __drizzle_migrations WHERE id NOT IN (SELECT id FROM __drizzle_migrations ORDER BY id LIMIT ?) AND hash <> 'an-edited-tag'",
  ).run(shipped);
  db.close();
}

const state = () => {
  const db = new Database(process.env.SQLITE_PATH!, { readonly: true });
  try {
    return {
      rows: db.prepare(`SELECT * FROM ${TABLE}`).all() as Record<
        string,
        unknown
      >[],
      hashes: (
        db
          .prepare("SELECT hash FROM __drizzle_migrations ORDER BY id")
          .all() as { hash: string }[]
      ).map((r) => r.hash),
      broken: db.pragma("foreign_key_check"),
    };
  } finally {
    db.close();
  }
};

/** The events (and their fields) the migrator logged while `run` ran. */
function logged(run: () => void): Record<string, unknown>[] {
  const spy = vi.spyOn(console, "log");
  try {
    run();
    return spy.mock.calls.map((c) => JSON.parse(String(c[0])));
  } finally {
    spy.mockRestore();
  }
}
const skipped = (events: Record<string, unknown>[]) =>
  events.filter((e) => e.event === "squash_recreate_skipped");

// Each test runs the real migrator in this process; on a busy runner that
// takes well past vitest's 15 s.
describe("a recreate in a replay", () => {
  it.each([
    ["before", 0],
    ["recreate", 0],
    ["latest", 1],
  ] as const)(
    "from the %s entry keeps the holding and ends at the latest schema",
    (at, skips) => {
      installAt(at);
      const events = logged(() => runSQLite());
      expect(events.map((e) => e.event)).toContain(
        "sqlite_squash_upgrade_complete",
      );
      expect(skipped(events)).toHaveLength(skips);
      const after = state();
      expect(after.hashes).toEqual(hashes());
      expect(after.rows).toEqual([expect.objectContaining(HOLDING)]);
      expect(after.rows[0]).not.toHaveProperty(DROPPED);
      expect(after.rows[0]).toHaveProperty(
        ADDED,
        at === "latest" ? "kept" : null,
      );
      expect(after.broken).toEqual([]);
    },
  );

  it("past it, a column no snapshot knows is kept with its value, with a warning", () => {
    installAt("latest", true);
    const events = logged(() => runSQLite());
    expect(skipped(events)).toEqual([
      expect.objectContaining({
        level: "warn",
        table: TABLE,
        unknownColumns: ["hand_col"],
      }),
    ]);
    const after = state();
    expect(after.rows).toEqual([
      expect.objectContaining({ ...HOLDING, hand_col: "KEEP-ME" }),
    ]);
    expect(after.hashes).toEqual(hashes());
  });

  it("a row the recreate can't copy stops the replay, with nothing changed", () => {
    installAt("before");
    const file = path.join(FOLDER, `${RECREATE_TAG}.sql`);
    fs.writeFileSync(
      file,
      fs
        .readFileSync(file, "utf8")
        .replace(/(SELECT .*)`shares`/, (_, head: string) => `${head}NULL`),
    );
    const before = state();
    expect(() => runSQLite()).toThrow(/NOT NULL constraint failed/);
    expect(state()).toEqual(before);
  });

  it("before it, a column no snapshot knows refuses the replay, with nothing changed", () => {
    installAt("before", true);
    const before = state();
    expect(() => runSQLite()).toThrow(
      `Table ${TABLE} has column(s) no Ledgr release made (hand_col), and this database is before ${RECREATE_TAG}, whose change to ${TABLE} can't be applied over them. Remove the column(s) or restore a backup, then start again. Nothing has been changed.`,
    );
    expect(state()).toEqual(before);
  });
}, 120_000);

describe("when a skip over an unknown column is provably before its entry", () => {
  const shape = (laterAdds: string[][]): RecreateShape => ({
    tag: "0099_invented",
    ownDrops: new Set(["dropped_col"]),
    known: new Set(["a", "dropped_col", "x", "y"]),
    laterAdds: laterAdds.map((c) => new Set(c)),
  });
  const skip = (present: string[], laterAdds: string[][]) => () =>
    refuseUnknownColumnSkip(
      "t",
      ["a", "hand_col", ...present],
      ["hand_col"],
      shape(laterAdds),
    );

  it("still holding a column the entry drops: refused", () => {
    expect(skip(["dropped_col"], [])).toThrow(/before 0099_invented/);
  });

  it("holding no later entry's added columns, each adding some: refused", () => {
    expect(skip([], [["x"], ["x", "y"]])).toThrow(/before 0099_invented/);
  });

  it("holding every column one later entry adds: past it, so only warned", () => {
    expect(skip(["x"], [["x"], ["x", "y"]])()).toEqual(["hand_col"]);
  });

  it("a later entry that adds nothing (a column added, then dropped again) proves nothing: only warned", () => {
    expect(skip([], [["x"], []])()).toEqual(["hand_col"]);
  });
});
