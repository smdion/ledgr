/**
 * Saved versions converted in place (saved-version-conversion.ts), shared by the SQLite and
 * PostgreSQL files: a version of every frozen release restores the same household after as before, a
 * second start writes nothing, and one that can't be converted stays as it was, named in the log.
 *
 * Imports only types and the converters' pure modules from the app (see ./backup-fence-cases).
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { asc, eq, sql } from "drizzle-orm";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { BackupData } from "@/lib/db/backup/backup-writer";
import { jsonArray } from "@/lib/db/migrate/converter-rows";
import * as changes from "../db/changes-by-profile-cases";
import * as held from "../db/held-values-cases";
import * as home from "../db/home-cases";
import * as shapes from "../db/old-shapes-cases";
import * as history from "../db/performance-history-cases";
import * as unread from "../db/unread-values-cases";
import { admin } from "../fixtures/restore-callers";
import type { FenceDb } from "./backup-fence-cases";
import { sortedRows } from "./same-version-restore-cases";

type Db = FenceDb["db"];
type Tables = Record<string, unknown[]>;

const FROZEN = path.resolve("tests/fixtures/frozen-backups");
const RELEASES = fs
  .readdirSync(FROZEN)
  .filter((f) => f.endsWith(".json.gz"))
  .sort();
const frozen = (file: string) =>
  JSON.parse(
    gunzipSync(fs.readFileSync(path.join(FROZEN, file))).toString("utf8"),
  ) as BackupData;

async function app() {
  const schema = await import("@/lib/db/schema");
  const versions = await import("@/lib/db/backup/version-logic");
  const { convertSavedVersions } =
    await import("@/lib/db/backup/saved-version-conversion");
  const { readSchemaVersion } = await import("@/lib/db/backup/schema-version");
  const { isPostgres } = await import("@/lib/db/dialect");
  return {
    schema,
    ...versions,
    convertSavedVersions,
    readSchemaVersion,
    isPostgres,
  };
}

/** A SQLite backup's rows as this database's own version holds them: on PostgreSQL each JSON
 *  column's text is its value. */
async function asSavedHere(tables: Tables): Promise<Tables> {
  const { isPostgres } = await app();
  if (!isPostgres()) return tables;
  const { schemaColumnsOfType } =
    await import("@/lib/db/backup/schema-columns");
  const json = schemaColumnsOfType((type) => type === "jsonb");
  return Object.fromEntries(
    Object.entries(tables).map(([table, rows]) => [
      table,
      rows.map((r) => {
        const row = { ...(r as Record<string, unknown>) };
        for (const { name } of json.get(table) ?? [])
          if (typeof row[name] === "string") row[name] = JSON.parse(row[name]);
        return row;
      }),
    ]),
  );
}

/** An invented household v0.12.7 could hold, and what this release's converters leave of it. */
type Household = {
  name: string;
  before: Tables;
  after: unknown;
  shown: (tables: Tables) => unknown;
};

const link = (assetId: number, syncDirection: string) => ({
  localId: `asset:${assetId}`,
  localName: `Example ${assetId}`,
  remoteAccountId: `r-${assetId}`,
  syncDirection,
  assetId,
});
/** The one-value tag's three converters. */
const ONE_VALUE: Household = {
  name: "one value, one owner and links that only read",
  before: {
    people: [
      {
        id: 701,
        name: "Example Person",
        date_of_birth: "1980-01-15",
        is_primary_user: true,
      },
    ],
    retirement_profiles: [{ id: 801, name: "Example" }],
    retirement_settings: [
      {
        id: 801,
        profile_id: 801,
        person_id: 701,
        return_after_retirement: "0.050000",
        annual_inflation: "0.030000",
        withdrawal_strategy: "constant_percentage",
        cp_ss_in_amount: true,
        vpw_ss_in_amount: false,
      },
    ],
    contribution_accounts: [
      {
        id: 301,
        account_type: "hsa",
        parent_category: "Retirement",
        tax_treatment: "hsa",
        ownership: "joint",
        employer_match_type: "none",
      },
    ],
    api_connections: [
      {
        id: 811,
        service: "ynab",
        config: {},
        account_mappings: [link(1, "push"), link(2, "both"), link(3, "pull")],
      },
    ],
  },
  after: {
    socialSecurityInAmount: true,
    owner: [701, "individual"],
    links: [link(2, "pull"), link(3, "pull")],
  },
  shown: (tables) => {
    const first = (table: string) =>
      tables[table]![0] as Record<string, unknown>;
    const hsa = first("contribution_accounts");
    return {
      socialSecurityInAmount: Boolean(
        first("retirement_settings")["ss_in_amount"],
      ),
      owner: [hsa["person_id"], hsa["ownership"]],
      links: jsonArray(first("api_connections")["account_mappings"]),
    };
  },
};

const person = (id: number, isPrimary: boolean) => ({
  id,
  name: `Example ${id}`,
  date_of_birth: "1980-01-15",
  is_primary_user: isPrimary,
});
const settingsOf = (personId: number, inflation: string) => ({
  id: personId,
  profile_id: 801,
  person_id: personId,
  return_after_retirement: "0.050000",
  annual_inflation: inflation,
});
/** A couple's profile had a settings row each; the plan read the primary person's. */
const COUPLE: Household = {
  name: "one settings row a profile",
  before: {
    people: [person(701, false), person(702, true)],
    retirement_profiles: [{ id: 801, name: "Example" }],
    retirement_settings: [
      settingsOf(701, "0.020000"),
      settingsOf(702, "0.040000"),
    ],
  },
  after: [[702, 0.04]],
  shown: (tables) =>
    (tables["retirement_settings"] as Record<string, unknown>[]).map((row) => [
      row["id"],
      Number(row["annual_inflation"]),
    ]),
};

type Row = Record<string, unknown>;
/** v0.12.7's demo household with a second profile of each kind, which its settings name as the
 *  active one, and two settings rows in each Retirement Profile. */
function twoOfEachKind(): Tables {
  const tables = structuredClone(frozen("v0.12.7.json.gz").tables) as Record<
    string,
    Row[]
  >;
  const addCopies = (table: string, changes: Row) => {
    const rows = tables[table]!;
    rows.push(
      ...rows.map((r) => ({
        ...r,
        ...changes,
        id: Number(r["id"]) + rows.length,
      })),
    );
  };
  for (const table of [
    "contribution_profiles",
    "salary_profiles",
    "retirement_profiles",
  ])
    addCopies(table, { name: "Example second" });
  addCopies("retirement_profile_people", { profile_id: 2 });
  addCopies("retirement_settings", { profile_id: 2, annual_inflation: "0.04" });
  tables["app_settings"] = tables["app_settings"]!.map((r) =>
    /^active_(contrib|salary|retirement)_profile_id$/.test(String(r["key"]))
      ? { ...r, value: "2" }
      : r,
  );
  return tables;
}
const TWO_OF_EACH_KIND: Household = {
  name: "two profiles of each kind",
  before: twoOfEachKind(),
  after: {
    contribution_profiles: [
      [1, false],
      [2, true],
    ],
    salary_profiles: [
      [1, false],
      [2, true],
    ],
    retirement_profiles: [
      [1, false],
      [2, true],
    ],
    // The primary person's row in each Retirement Profile.
    settings: [
      [1, 1, 0.03],
      [3, 2, 0.04],
    ],
  },
  shown: (tables) => {
    const rows = (table: string) =>
      (tables[table] as Row[]).sort(
        (a, b) => Number(a["id"]) - Number(b["id"]),
      );
    const active = (table: string) =>
      rows(table).map((r) => [r["id"], Boolean(r["is_active"])]);
    return {
      contribution_profiles: active("contribution_profiles"),
      salary_profiles: active("salary_profiles"),
      retirement_profiles: active("retirement_profiles"),
      settings: rows("retirement_settings").map((r) => [
        r["id"],
        r["profile_id"],
        Number(r["annual_inflation"]),
      ]),
    };
  },
};

type Entries = Record<string, object>;
/** A Salary Profile's entries with every field v0.12.7 saves: a restore refuses one that lacks any. */
const wholeEntries = (entries: Entries): Entries =>
  Object.fromEntries(
    Object.entries(entries).map(([jobId, entry]) => [
      jobId,
      {
        bonusPercent: 0,
        bonusMultiplier: 1,
        monthsInBonusYear: 12,
        bonusOverride: null,
        payPeriod: "biweekly",
        payWeek: "even",
        anchorPayDate: null,
        budgetPeriodsPerMonth: null,
        w4FilingStatus: "MFJ",
        w4Box2cChecked: false,
        additionalFedWithholding: 0,
        bonusMonth: null,
        bonusDayOfMonth: null,
        extraPaycheckRouting: null,
        ...entry,
      },
    ]),
  );

const HOUSEHOLDS: readonly Household[] = [
  {
    name: "Performance history",
    before: history.BEFORE,
    after: history.AFTER,
    shown: history.historyShown,
  },
  {
    name: "values nothing reads",
    before: {
      ...unread.asText(),
      salary_profiles: unread.BEFORE["salary_profiles"]!.map((r) => ({
        ...r,
        salaries: wholeEntries(r["salaries"] as Entries),
      })),
    },
    after: {
      ...unread.AFTER,
      // A restore adds the filing-status marker.
      settings: [...unread.AFTER.settings, "tax_filing_status_upgrade"],
      salaries: Object.fromEntries(
        Object.entries(unread.AFTER.salaries).map(([id, entries]) => [
          id,
          wholeEntries(entries),
        ]),
      ),
    },
    shown: unread.shown,
  },
  ONE_VALUE,
  {
    name: "changes by year",
    before: changes.BEFORE,
    after: changes.AFTER_IN_ORDER,
    shown: changes.shown,
  },
  {
    name: "the home",
    before: home.BEFORE,
    after: home.AFTER,
    shown: home.shown,
  },
  {
    name: "old shapes",
    before: { ...shapes.SPLIT_ROWS, ...shapes.BASIS_ROWS, ...shapes.BEFORE },
    after: {
      shapes: shapes.AFTER,
      splits: shapes.SPLITS.map(([, , after]) => after),
      basis: shapes.BASIS.map(([, , after]) => after),
    },
    shown: (tables) => ({
      shapes: shapes.shown(tables),
      splits: shapes.splitsShown(tables),
      basis: shapes.basisShown(tables),
    }),
  },
  {
    name: "values no save takes",
    before: held.BEFORE,
    after: held.AFTER,
    shown: held.shown,
  },
  COUPLE,
  TWO_OF_EACH_KIND,
];

/** Rows as SQLite holds them: each JSON value as text. */
const jsonAsText = (tables: Tables): Tables =>
  Object.fromEntries(
    Object.entries(tables).map(([table, rows]) => [
      table,
      rows.map((row) =>
        Object.fromEntries(
          Object.entries(row as Record<string, unknown>).map(([k, v]) => [
            k,
            typeof v === "object" && v !== null ? JSON.stringify(v) : v,
          ]),
        ),
      ),
    ]),
  );

/** Saves `tables` as a version an older release wrote. */
async function saveVersion(
  db: Db,
  name: string,
  schemaVersion: string,
  tables: Record<string, unknown>,
) {
  const { schema } = await app();
  const rowCount = (data: unknown) => (Array.isArray(data) ? data.length : 0);
  const [version] = await db
    .insert(schema.stateVersions)
    .values({
      name,
      versionType: "manual",
      schemaVersion,
      tableCount: Object.keys(tables).length,
      totalRows: Object.values(tables).reduce<number>(
        (sum, data) => sum + rowCount(data),
        0,
      ),
      createdAt: new Date("2026-06-15T12:00:00.000Z"),
      createdBy: "test",
    })
    .returning();
  for (const [tableName, data] of Object.entries(tables))
    await db.insert(schema.stateVersionTables).values({
      versionId: version!.id,
      tableName,
      rowCount: rowCount(data),
      data: data as unknown[],
    });
  return version!.id;
}

/** Every version and its tables, as stored. */
async function stored(db: Db) {
  const { schema } = await app();
  return {
    versions: await db
      .select()
      .from(schema.stateVersions)
      .orderBy(asc(schema.stateVersions.id)),
    tables: await db
      .select()
      .from(schema.stateVersionTables)
      .orderBy(asc(schema.stateVersionTables.id)),
  };
}

/** SQLite never reuses an id, and a restore adds what a version lacks (a newer tax year) under the
 *  next ones: each restore here starts from the same ids, as on PostgreSQL. */
async function forgetUsedIds(db: Db) {
  const { isPostgres } = await app();
  if (isPostgres()) return;
  const { execRaw } = await import("@/lib/db/compat");
  await execRaw(db, sql.raw("DELETE FROM sqlite_sequence"));
}

/** Every backed-up table's rows now; a time the restore itself wrote reads as "now". */
async function rowsNow(db: Db) {
  const { exportBackup } = await app();
  const { tables } = await exportBackup(db);
  const started = Date.now() - 10 * 60_000;
  const text = JSON.stringify(tables, (key, value: unknown) => {
    // A connection's keys, encrypted anew at each restore.
    if (key === "config") return "encrypted";
    if (!key.endsWith("_at") || value === null) return value;
    const ms =
      typeof value === "number" ? value * 1000 : Date.parse(`${value}`);
    return ms > started ? "now" : value;
  });
  return sortedRows(JSON.parse(text) as Tables);
}

export function savedVersionConversionCases(fresh: () => Promise<FenceDb>) {
  let folder: string;
  let savedFolder: string | undefined;
  let logged: Record<string, unknown>[];

  beforeEach(() => {
    savedFolder = process.env.LEDGR_BACKUP_DIR;
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "ledgr-saved-versions-"));
    process.env.LEDGR_BACKUP_DIR = folder;
    logged = [];
    vi.spyOn(console, "log").mockImplementation((line: unknown) => {
      logged.push(JSON.parse(String(line)) as Record<string, unknown>);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (savedFolder === undefined) delete process.env.LEDGR_BACKUP_DIR;
    else process.env.LEDGR_BACKUP_DIR = savedFolder;
    fs.rmSync(folder, { recursive: true, force: true });
  });
  const events = (event: string) => logged.filter((l) => l["event"] === event);

  it("a version of every frozen release restores the same household after it is converted, and a second start writes nothing", async () => {
    const { db, done } = await fresh();
    try {
      const { schema, restoreVersion, ...a } = await app();
      const saved: { file: string; id: number; names: string[] }[] = [];
      // A backup already at this version has nothing to convert.
      let older = 0;
      for (const file of RELEASES) {
        const backup = frozen(file);
        if (backup.schemaVersion !== a.readSchemaVersion()) older += 1;
        const tables = await asSavedHere(backup.tables);
        const id = await saveVersion(db, file, backup.schemaVersion, tables);
        saved.push({ file, id, names: Object.keys(tables) });
      }
      const restoredRows = async (id: number) => {
        await forgetUsedIds(db);
        await restoreVersion(db, id, admin);
        return rowsNow(db);
      };
      const before = new Map<
        string,
        Awaited<ReturnType<typeof restoredRows>>
      >();
      for (const { file, id } of saved)
        before.set(file, await restoredRows(id));

      await a.convertSavedVersions(db);

      expect(events("saved_version_not_converted")).toEqual([]);
      expect(events("saved_versions_converted")).toMatchObject([
        {
          converted: older,
          leftAsTheyAre: 0,
          originalsIn: folder,
        },
      ]);
      for (const { file, id, names } of saved) {
        const [version] = await db
          .select()
          .from(schema.stateVersions)
          .where(eq(schema.stateVersions.id, id));
        const tables = await db
          .select()
          .from(schema.stateVersionTables)
          .where(eq(schema.stateVersionTables.versionId, id));
        expect(version, file).toMatchObject({
          name: file,
          schemaVersion: a.readSchemaVersion(),
          tableCount: tables.length,
          totalRows: tables.reduce((sum, t) => sum + t.data.length, 0),
          createdAt: new Date("2026-06-15T12:00:00.000Z"),
        });
        // A restore's warning reads which tables a version has never held.
        const added = tables.filter((t) => !names.includes(t.tableName));
        expect(
          added.filter((t) => t.data.length === 0),
          file,
        ).toEqual([]);
        expect(await restoredRows(id), file).toEqual(before.get(file));
      }

      const after = await stored(db);
      await a.convertSavedVersions(db);
      expect(await stored(db)).toEqual(after);
    } finally {
      await done();
    }
    // Two restores of every release: minutes on PostgreSQL when the machine is busy.
  }, 900_000);

  it("one v0.12.7 saved passes through every converter of this release, and restores the same as before", async () => {
    const { db, done } = await fresh();
    try {
      const { schema, restoreVersion, convertSavedVersions } = await app();
      const { schemaVersion } = frozen("v0.12.7.json.gz");
      const saved: { id: number; household: Household }[] = [];
      for (const household of HOUSEHOLDS) {
        const tables = await asSavedHere(jsonAsText(household.before));
        const id = await saveVersion(
          db,
          household.name,
          schemaVersion,
          tables as Tables,
        );
        saved.push({ id, household });
      }
      const restoredRows = async (id: number) => {
        await forgetUsedIds(db);
        await restoreVersion(db, id, admin);
        return rowsNow(db);
      };
      const before = new Map<number, unknown>();
      for (const { id } of saved) before.set(id, await restoredRows(id));

      await convertSavedVersions(db);

      expect(events("saved_version_not_converted")).toEqual([]);
      for (const { id, household } of saved) {
        const tables = await db
          .select()
          .from(schema.stateVersionTables)
          .where(eq(schema.stateVersionTables.versionId, id));
        expect(
          household.shown(
            Object.fromEntries(
              tables.map((t) => [t.tableName, t.data as unknown[]]),
            ),
          ),
          household.name,
        ).toEqual(household.after);
        expect(await restoredRows(id), household.name).toEqual(before.get(id));
      }
    } finally {
      await done();
    }
  }, 300_000);

  it("a v0.12.7 backup with two profiles of each kind imports with the ones its settings named active", async () => {
    const { db, done } = await fresh();
    try {
      const { importBackup, exportBackup } = await app();
      const { before, after, shown } = TWO_OF_EACH_KIND;
      await importBackup(
        db,
        { ...frozen("v0.12.7.json.gz"), tables: before },
        admin,
      );
      expect(shown((await exportBackup(db)).tables)).toEqual(after);
    } finally {
      await done();
    }
  }, 60_000);

  it("keeps each original as a backup file that imports, readable by its owner only", async () => {
    const { db, done } = await fresh();
    try {
      const { importBackup, restoreVersion, ...a } = await app();
      const backup = frozen("v0.8.15.json.gz");
      const id = await saveVersion(
        db,
        "Example",
        backup.schemaVersion,
        await asSavedHere(backup.tables),
      );
      await forgetUsedIds(db);
      await restoreVersion(db, id, admin);
      const before = await rowsNow(db);
      await a.convertSavedVersions(db);

      const files = fs.readdirSync(folder);
      expect(files).toEqual([
        `saved-version-${id}-2026-06-15T12-00-00-000Z-${backup.schemaVersion}.json`,
      ]);
      const file = path.join(folder, files[0]!);
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      const original = JSON.parse(fs.readFileSync(file, "utf8")) as BackupData;
      expect(original.schemaVersion).toBe(backup.schemaVersion);
      await forgetUsedIds(db);
      await importBackup(db, original, admin);
      expect(await rowsNow(db)).toEqual(before);
    } finally {
      await done();
    }
  }, 60_000);

  it("text saved without its JSON quotes and a time without its offset are converted", async () => {
    const { db, done } = await fresh();
    try {
      const { schema, convertSavedVersions, isPostgres, restoreVersion } =
        await app();
      const { SQLITE_JSON_QUOTE_TAG } =
        await import("@/lib/db/migrate/v0113-sqlite-json-quote");
      const { pgJournal } = await import("../helpers/release-journals");
      const tags = pgJournal.entries.map((e) => e.tag);
      const before = tags[tags.indexOf(SQLITE_JSON_QUOTE_TAG) - 1]!;
      const id = await saveVersion(db, "Example", before, {
        app_settings: [{ id: 1, key: "example_setting", value: "plain text" }],
        portfolio_snapshots: [
          {
            id: 1,
            snapshot_date: "2026-01-01",
            created_at: "2026-01-01 08:30:00",
          },
        ],
      });
      await convertSavedVersions(db);
      const tables = await db
        .select()
        .from(schema.stateVersionTables)
        .where(eq(schema.stateVersionTables.versionId, id));
      const rows = (name: string) =>
        tables.find((t) => t.tableName === name)!.data as Record<
          string,
          unknown
        >[];
      const setting = rows("app_settings").find(
        (r) => r["key"] === "example_setting",
      )!;
      expect(setting["value"]).toBe(
        isPostgres() ? "plain text" : '"plain text"',
      );
      expect(rows("portfolio_snapshots")[0]!["created_at"]).toBe(
        isPostgres()
          ? "2026-01-01 08:30:00Z"
          : Date.UTC(2026, 0, 1, 8, 30) / 1000,
      );
      await restoreVersion(db, id, admin);
      const [snapshot] = await db.select().from(schema.portfolioSnapshots);
      expect(snapshot!.createdAt).toEqual(new Date("2026-01-01T08:30:00Z"));
    } finally {
      await done();
    }
  });

  it("one that can't be converted stays as it was and is named in the log, and the rest are converted", async () => {
    const { db, done } = await fresh();
    try {
      const { convertSavedVersions, readSchemaVersion } = await app();
      const people = [
        { id: 1, name: "Example Person", date_of_birth: "1980-01-15" },
      ];
      const newer = await saveVersion(db, "From a newer Ledgr", "9999_newer", {
        people,
      });
      const broken = await saveVersion(
        db,
        "Broken",
        "0000_v0114_initial_schema",
        {
          people,
          jobs: { not: "a list" },
        },
      );
      const fine = await saveVersion(db, "Fine", "0000_v0114_initial_schema", {
        people,
      });
      const before = await stored(db);
      await convertSavedVersions(db);
      const after = await stored(db);

      const of = (s: Awaited<ReturnType<typeof stored>>, id: number) => ({
        version: s.versions.find((v) => v.id === id),
        tables: s.tables.filter((t) => t.versionId === id),
      });
      for (const id of [newer, broken])
        expect(of(after, id)).toEqual(of(before, id));
      expect(of(after, fine).version!.schemaVersion).toBe(readSchemaVersion());
      expect(events("saved_version_not_converted")).toMatchObject([
        {
          level: "warn",
          id: newer,
          name: "From a newer Ledgr",
          schemaVersion: "9999_newer",
        },
        {
          level: "warn",
          id: broken,
          name: "Broken",
          error: "Error: Its table jobs isn't a list of rows",
        },
      ]);
      expect(events("saved_versions_converted")).toMatchObject([
        { converted: 1, leftAsTheyAre: 2 },
      ]);
      // The original of each is in the folder, whether or not it was converted.
      const originals = fs
        .readdirSync(folder)
        .map(
          (f) =>
            JSON.parse(
              fs.readFileSync(path.join(folder, f), "utf8"),
            ) as BackupData,
        );
      expect(originals.map((o) => [o.schemaVersion, o.tables])).toEqual([
        ["9999_newer", { people }],
        ["0000_v0114_initial_schema", { people, jobs: { not: "a list" } }],
        ["0000_v0114_initial_schema", { people }],
      ]);
    } finally {
      await done();
    }
  });

  it("one whose original can't be written stays as it was and is named in the log, and the rest are converted", async () => {
    const { db, done } = await fresh();
    try {
      const { convertSavedVersions, readSchemaVersion } = await app();
      const tag = "0000_v0114_initial_schema";
      const tables = {
        people: [
          { id: 1, name: "Example Person", date_of_birth: "1980-01-15" },
        ],
      };
      const blocked = await saveVersion(db, "Blocked", tag, tables);
      const fine = await saveVersion(db, "Fine", tag, tables);
      // A folder where its file would go.
      fs.mkdirSync(
        path.join(
          folder,
          `saved-version-${blocked}-2026-06-15T12-00-00-000Z-${tag}.json`,
        ),
      );
      const before = await stored(db);
      await convertSavedVersions(db);
      const after = await stored(db);

      const of = (s: Awaited<ReturnType<typeof stored>>) => [
        s.versions.find((v) => v.id === blocked),
        s.tables.filter((t) => t.versionId === blocked),
      ];
      expect(of(after)).toEqual(of(before));
      expect(after.versions.find((v) => v.id === fine)!.schemaVersion).toBe(
        readSchemaVersion(),
      );
      expect(events("saved_version_not_converted")).toMatchObject([
        { id: blocked, name: "Blocked" },
      ]);
    } finally {
      await done();
    }
  });
}
