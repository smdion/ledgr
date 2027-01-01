/**
 * The registry as a whole: it holds every exported converter, by tag in
 * journal order, and each run again over its own output writes nothing. The
 * bridge converted everything older, so the list is empty until a migration
 * here changes stored data.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import * as path from "node:path";
import { runSQLite } from "../../db-migrate";
import {
  MIGRATION_CONVERTERS,
  tagConverters,
} from "@/lib/db/migrate/migration-converters";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { expectRegistryReplaySafe } from "./converter-replay";
import { openMigratorDir, type MigratorDir } from "../helpers/migrator-dir";

describe("the converter registry at the journal head", () => {
  let migrator: MigratorDir;

  beforeEach(() => {
    migrator = openMigratorDir("ledgr-converter-registry-", "shipped");
    runSQLite();
  });
  afterEach(() => migrator.close());

  it("run twice, writes nothing the second time", () => {
    const db = new Database(process.env.SQLITE_PATH!);
    expectRegistryReplaySafe(db);
    db.close();
  });
});

/** Every converter a migrate module exports, named by its file and export. */
const EXPORTED = Object.entries(
  import.meta.glob<Record<string, unknown>>("../../src/lib/db/migrate/*.ts", {
    eager: true,
  }),
).flatMap(([file, exports]) =>
  Object.entries(exports)
    .filter(([, value]) => typeof Object(value).convert === "function")
    .map(([name, value]) => ({
      name: `${path.basename(file)} ${name}`,
      value,
    })),
);

describe("the registry's list", () => {
  it("holds every converter a migrate module exports, so a restore runs each one", () => {
    const registered = new Set<unknown>(
      Object.keys(MIGRATION_CONVERTERS).flatMap((tag) => tagConverters(tag)),
    );
    expect(
      EXPORTED.filter((c) => !registered.has(c.value)).map((c) => c.name),
    ).toEqual([]);
  });

  it("lists its tags in the order both journals hold, the order installs ran them", () => {
    const journal = pgJournal.entries.map((e) => e.tag);
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(journal);
    const tags = Object.keys(MIGRATION_CONVERTERS).map((tag) => ({
      tag,
      at: journal.indexOf(tag),
    }));
    expect(tags.filter((t) => t.at === -1)).toEqual([]);
    expect(tags).toEqual([...tags].sort((a, b) => a.at - b.at));
  });
});
