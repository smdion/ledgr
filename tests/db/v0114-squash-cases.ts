/**
 * The v0.11.4 squash through the real migrator's schema step, on either
 * database: which installs it upgrades (and what it keeps), and which it
 * refuses, untouched. A v0.11.3 install is the baseline's schema with the 49
 * frozen hashes recorded; the household rows are invented.
 */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  schemaLabel,
  snapshotColumns,
  UpgradePathError,
} from "../../db-migrate";
import type { SquashedLine } from "@/lib/db/migrate/squashed-lines";
import { sampleJournalPoints } from "../helpers/journal-sample";
import { CASES, CLASSES, reading } from "./correlation-source-cases";
import { CASES as COUNTS_AS_CASES, CATEGORIES } from "./counts-as-cases";
import { addInventedTag, withoutColumn } from "./invented-tag";
import {
  centsByYear,
  ENTRIES,
  LOAN_IDS,
  MERGED,
} from "./property-tax-years-cases";
import {
  AFTER_ALL as SS_AFTER,
  amounts,
  PEOPLE as SS_PEOPLE,
  PERSON_ROWS as SS_PERSON_ROWS,
  PROFILES as SS_PROFILES,
  SETTINGS as SS_SETTINGS,
} from "./social-security-amount-cases";
import {
  ACCOUNT as FIGURES_ACCOUNT,
  AFTER as FIGURES_AFTER,
  days,
  RECORDS as FIGURES_RECORDS,
  SETTINGS as FIGURES_SETTINGS,
  TAG as FIGURES_TAG,
} from "./figures-through-cases";
import {
  ACCOUNTS as SCALING_ACCOUNTS,
  AFTER as SCALING_AFTER,
  scalings,
} from "./limited-account-scaling-cases";
import {
  AFTER as PORTFOLIO_AFTER,
  BEFORE as PORTFOLIO_BEFORE,
  CONVERTED as PORTFOLIO_TABLES,
  shown as portfolioShown,
  TAG as PORTFOLIO_TAG,
  TWO_MATCHES,
} from "./portfolio-brokerage-only-cases";
import {
  AFTER as HISTORY_AFTER,
  BEFORE as HISTORY_BEFORE,
  historyShown,
  NOT_A_NUMBER,
  REFUSED,
  TAG as HISTORY_TAG,
  totalsShown,
} from "./performance-history-cases";
import {
  AFTER as UNREAD_AFTER,
  asText as unreadAsText,
  shown as unreadShown,
} from "./unread-values-cases";
import {
  AFTER_IN_ORDER as CHANGES_AFTER,
  BEFORE as CHANGES_BEFORE,
  shown as changesShown,
  TAG as CHANGES_TAG,
} from "./changes-by-profile-cases";
import {
  AFTER as HOME_AFTER,
  BEFORE as HOME_BEFORE,
  shown as homeShown,
  TAG as HOME_TAG,
} from "./home-cases";
import {
  AFTER as OLD_SHAPES_AFTER,
  BASIS,
  BASIS_ROWS,
  basisShown,
  BEFORE as OLD_SHAPES_BEFORE,
  shown as oldShapesShown,
  SPLIT_ROWS,
  SPLITS,
  splitsShown,
  TAG as OLD_SHAPES_TAG,
} from "./old-shapes-cases";
import {
  AFTER as HELD_VALUES_AFTER,
  BEFORE as HELD_VALUES_BEFORE,
  shown as heldValuesShown,
  TAG as HELD_VALUES_TAG,
} from "./held-values-cases";
import { COUNTS_AS_TAG } from "@/lib/db/backup/restore-counts-as";
import { DROP_UNREAD_TAG } from "@/lib/db/migrate/v0128-drops";
import { ONE_SETTINGS_ROW_TAG } from "@/lib/db/migrate/v0128-one-settings-row";
import { ONE_VALUE_TAG } from "@/lib/db/migrate/v0128-social-security-in-amount";
import { ACTIVE_PROFILES_TAG } from "@/lib/db/migrate/v0128-active-profiles";

type Row = Record<string, unknown>;
type Entry = { idx: number; tag: string; when: number };

/** One database under test, in a scratch copy of the migrations folder. */
export type SquashDatabase = {
  readonly folder: "drizzle" | "drizzle-sqlite";
  readonly migrationsTable: string;
  readonly squashed: SquashedLine;
  /** An empty database, and the shipped migrations in the working folder. */
  reset(): Promise<void>;
  exec(sql: string): Promise<void>;
  rows(sql: string): Promise<Row[]>;
  /** Every table's columns, by name. */
  columns(): Promise<Map<string, string[]>>;
  indexes(): Promise<string[]>;
  migrate(): Promise<void>;
  /** The pre-upgrade backups written since the reset. */
  backups(): string[];
};

/** On SQLite the migrations table is among the household's. */
const MIGRATIONS = "__drizzle_migrations";

const GROWTH_TAG = "0018_v0125_growth_choice";

/** Profiles beside the ones a new database starts with. */
const ACTIVE_BEFORE: Record<string, Row[]> = {
  contribution_profiles: [851, 852].map((id) => ({
    id,
    name: `Example ${id}`,
    contribution_active_fields: "{}",
  })),
  salary_profiles: [{ id: 861, name: "Example 861", salaries: "{}" }],
  retirement_profiles: [872, 871].map((id) => ({ id, name: `Example ${id}` })),
};

const sha = (text: string) =>
  crypto.createHash("sha256").update(text).digest("hex");

const HOUSEHOLD = [
  `INSERT INTO "people" ("id", "name", "date_of_birth") VALUES (1, 'Alex', '1980-06-15')`,
  `INSERT INTO "jobs" ("id", "person_id", "employer_name", "start_date") VALUES (5, 1, 'Example Co', '2015-01-01')`,
  `INSERT INTO "historical_salaries" ("id", "person_id", "year", "salary") VALUES (1, 1, 2024, '50000.00')`,
  `INSERT INTO "salary_profiles" ("id", "name", "salaries") VALUES (7, 'Example', '{"5":{"mode":"job"}}')`,
  `INSERT INTO "contribution_profiles" ("id", "name", "contribution_active_fields") VALUES (8, 'Example', '{}')`,
  `INSERT INTO "app_settings" ("key", "value") VALUES ('example_setting', '"kept"')`,
  `INSERT INTO "annual_performance" ("id", "year", "category", "beginning_balance", "total_contributions", "yearly_gain_loss", "ending_balance", "lifetime_gains", "lifetime_contributions", "lifetime_match", "is_finalized", "is_immutable") VALUES (3, 2024, 'HSA', '100.00', '20.00', '5.00', '125.00', '5.00', '20.00', '0.00', true, true)`,
  `INSERT INTO "retirement_scenarios" ("id", "name", "withdrawal_rate", "target_annual_income", "annual_inflation") VALUES (2, 'Example', '0.040000', '60000.00', '0.030000')`,
];

export function squashCases(db: SquashDatabase): void {
  const journalPath = () => path.join(db.folder, "meta", "_journal.json");
  const entries = () =>
    (
      JSON.parse(fs.readFileSync(journalPath(), "utf8")) as {
        entries: Entry[];
      }
    ).entries;
  const sqlOf = (tag: string) =>
    fs.readFileSync(path.join(db.folder, `${tag}.sql`), "utf8");
  const hashes = () => entries().map((e) => sha(sqlOf(e.tag)));
  const lineHashes = Object.keys(db.squashed.line);
  const shippedEntries = entries();

  const recorded = async () =>
    (
      await db.rows(
        `SELECT hash FROM ${db.migrationsTable} ORDER BY created_at`,
      )
    ).map((r) => String(r["hash"]));
  const record = async (list: readonly string[]) => {
    for (const [i, hash] of list.entries())
      await db.exec(
        `INSERT INTO ${db.migrationsTable} (hash, created_at) VALUES ('${hash}', ${i + 1})`,
      );
  };

  /** The migrator's own first run of `through` entries, so its migrations
   *  table is the real one; the journal is the shipped one again after. */
  async function installThrough(through: number) {
    const shipped = fs.readFileSync(journalPath(), "utf8");
    const journal = JSON.parse(shipped) as { entries: Entry[] };
    journal.entries = journal.entries.slice(0, through);
    fs.writeFileSync(journalPath(), JSON.stringify(journal));
    await db.migrate();
    fs.writeFileSync(journalPath(), shipped);
  }

  /** A household at the baseline's schema that recorded `list`. */
  async function install(list: readonly string[]) {
    await installThrough(1);
    for (const sql of HOUSEHOLD) await db.exec(sql);
    await db.exec(`DELETE FROM ${db.migrationsTable}`);
    await record(list);
  }

  /** Every table's rows, columns and indexes; not the backup's own flag. */
  async function dump() {
    const columns = await db.columns();
    const tables: Record<string, Row[]> = {};
    for (const table of [...columns.keys()].sort())
      tables[table] = (await db.rows(`SELECT * FROM "${table}"`))
        .filter((r) => r["key"] !== "pre_upgrade_backup")
        .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    return {
      tables,
      columns: [...columns].sort(([a], [b]) => (a < b ? -1 : 1)),
      indexes: (await db.indexes()).sort(),
    };
  }

  /** `rows` as the journal's own tags leave them: without what they drop, with
   *  each table they add, empty, and each column they add, null. */
  function asJournalLeaves(tables: Record<string, Row[]>) {
    const at = snapshotColumns(db.folder, entries().at(-1)!.idx);
    return Object.fromEntries(
      [...at].map(([table, columns]) => [
        table,
        (tables[table] ?? []).map((row) =>
          Object.fromEntries(columns.map((c) => [c, c in row ? row[c] : null])),
        ),
      ]),
    );
  }

  const addTag = (sql: string, change?: Parameters<typeof addInventedTag>[2]) =>
    addInventedTag(db.folder, sql, change);
  const DROP_PART_D = `ALTER TABLE "people" DROP COLUMN "medicare_part_d";`;
  const dropsPartD = withoutColumn("people", "medicare_part_d");

  async function expectRefused(message: RegExp) {
    const before = await dump();
    const run = db.migrate();
    await expect(run).rejects.toThrow(UpgradePathError);
    await expect(run).rejects.toThrow(message);
    await expect(run).rejects.toThrow(/Nothing has been changed\.$/);
    expect(await dump()).toEqual(before);
    expect(db.backups()).toEqual([]);
  }

  beforeEach(() => db.reset());

  describe("installs it upgrades", () => {
    it("a fresh install records the journal, with one active profile of each kind and no backup", async () => {
      await db.migrate();
      expect(await recorded()).toEqual(hashes());
      expect(
        await db.rows(
          `SELECT "id" FROM "contribution_profiles" WHERE "is_active" UNION ALL SELECT "id" FROM "salary_profiles" WHERE "is_active"`,
        ),
      ).toEqual([{ id: 1 }, { id: 1 }]);
      expect(db.backups()).toEqual([]);
    });

    it("a v0.11.3 install's property tax becomes one entry a year, the same total, kept when its loan goes", async () => {
      await install(lineHashes);
      const text = (v: string | null) => (v === null ? "NULL" : `'${v}'`);
      for (const id of LOAN_IDS)
        await db.exec(
          `INSERT INTO "mortgage_loans" ("id", "name", "refinanced_from_id", "principal_and_interest", "interest_rate", "term_years", "original_loan_amount", "first_payment_date", "property_value_purchase") VALUES (${id}, 'Example ${id}', ${id === 10 ? 9 : "NULL"}, '1000.00', '0.050000', 30, '200000.00', '2020-01-01', '300000.00')`,
        );
      for (const e of ENTRIES)
        await db.exec(
          `INSERT INTO "property_taxes" ("id", "loan_id", "year", "assessed_value", "tax_amount", "note") VALUES (${e.id}, ${e.loan_id}, ${e.year}, ${text(e.assessed_value)}, '${e.tax_amount}', ${text(e.note)})`,
        );
      const stored = () =>
        db.rows(
          `SELECT "id", "year", "assessed_value", "tax_amount", "note" FROM "property_taxes" ORDER BY "year"`,
        );
      await db.migrate();
      expect(await stored()).toEqual(MERGED);
      expect(centsByYear(MERGED)).toEqual(centsByYear(ENTRIES));
      expect((await db.columns()).get("property_taxes")).not.toContain(
        "loan_id",
      );
      const indexes = await db.indexes();
      expect(indexes).toContain("property_taxes_year_idx");
      expect(indexes).not.toContain("property_taxes_loan_year_idx");
      await expect(
        db.exec(
          `INSERT INTO "property_taxes" ("year", "tax_amount") VALUES (2021, '1.00')`,
        ),
      ).rejects.toThrow(/unique/i);
      await db.exec(`DELETE FROM "mortgage_loans"`);
      await db.migrate();
      expect(await stored()).toEqual(MERGED);
    });

    it.each(CASES)(
      "a v0.11.3 install's correlations: %s",
      async (_, pairs, after) => {
        await install(lineHashes);
        for (const c of CLASSES)
          await db.exec(
            `INSERT INTO "asset_class_params" ("id", "name", "mean_return", "std_dev") VALUES (${c.id}, '${c.name}', '${c.mean_return}', '${c.std_dev}')`,
          );
        for (const p of pairs)
          await db.exec(
            `INSERT INTO "asset_class_correlations" ("id", "class_a_id", "class_b_id", "correlation") VALUES (${p.id}, ${p.class_a_id}, ${p.class_b_id}, '${p.correlation}')`,
          );
        const stored = async () =>
          reading(await db.rows(`SELECT * FROM "asset_class_correlations"`));
        await db.migrate();
        expect(await stored()).toEqual(after);
        await db.migrate();
        expect(await stored()).toEqual(after);
      },
    );

    it("a v0.11.3 install's classes at Vanguard's forecast move to market history; a typed one stays", async () => {
      await install(lineHashes);
      const vanguard =
        "Vanguard Capital Markets Model, 30-year forecasts, October 31, 2026";
      await db.exec(
        `INSERT INTO "asset_class_params" ("id", "name", "mean_return", "std_dev", "source", "kind") VALUES (1, 'US Equities', '0.060000', '0.168000', '${vanguard}', 'compounded'), (2, 'Cash', '0.040000', '0.015000', NULL, 'compounded')`,
      );
      const stored = async () =>
        (
          await db.rows(
            `SELECT "id", "mean_return", "std_dev", "source" FROM "asset_class_params" ORDER BY "id"`,
          )
        ).map((r) => [
          Number(r["mean_return"]),
          Number(r["std_dev"]),
          r["source"],
        ]);
      const after = [
        [0.066, 0.167, "Ledgr, from public market history, 1961 to 2026"],
        [0.04, 0.015, null],
      ];
      await db.migrate();
      expect(await stored()).toEqual(after);
      await db.migrate();
      expect(await stored()).toEqual(after);
    });

    it("an install's typed Social Security Benefits become one amount at full retirement age, and a stored $0 is not entered", async () => {
      await install(lineHashes);
      const insert = async (table: string, rows: readonly object[]) => {
        for (const row of rows)
          await db.exec(
            `INSERT INTO "${table}" (${Object.keys(row)
              .map((c) => `"${c}"`)
              .join(", ")}) VALUES (${Object.values(row)
              .map((v) => (typeof v === "string" ? `'${v}'` : String(v)))
              .join(", ")})`,
          );
      };
      // The household already holds Alex, person 1.
      await insert("people", SS_PEOPLE.slice(1));
      await db.exec(`UPDATE "people" SET "is_primary_user" = true`);
      await db.exec(
        `UPDATE "people" SET "is_primary_user" = false WHERE "id" > 1`,
      );
      await insert("retirement_profiles", SS_PROFILES);
      await insert(
        "retirement_settings",
        SS_SETTINGS.map((s) => ({ ...s, withdrawal_rate: "0.040000" })),
      );
      await insert("retirement_profile_people", SS_PERSON_ROWS);
      const stored = async () =>
        amounts(await db.rows(`SELECT * FROM "retirement_profile_people"`));
      await db.migrate();
      expect(await stored()).toEqual(SS_AFTER);
      expect(
        (await db.columns()).get("retirement_profile_people"),
      ).not.toContain("social_security_monthly");
      // A $0 typed after the upgrade stays $0.
      await db.exec(
        `UPDATE "retirement_profile_people" SET "social_security_pia" = '0.00' WHERE "id" = 23`,
      );
      await db.migrate();
      expect(await stored()).toEqual(
        SS_AFTER.map((r) => (r.id === 23 ? { ...r, pia: 0 } : r)),
      );
    });

    // The tag right before it too: its journal time must be the later one, or the migrator skips it.
    it.each([
      ["a v0.11.3 install", () => install(lineHashes)],
      [
        "an install at the tag before",
        () =>
          installThrough(
            shippedEntries.findIndex((e) => e.tag === FIGURES_TAG),
          ),
      ],
    ])(
      "%s: each Performance row gets the day its money runs through, and a second start changes none",
      async (_from, start) => {
        await start();
        const insert = (table: string, row: Row) => {
          const cells = Object.values(row).map((v) =>
            typeof v === "string" ? `'${v}'` : String(v),
          );
          return db.exec(
            `INSERT INTO "${table}" (${Object.keys(row)
              .map((c) => `"${c}"`)
              .join(", ")}) VALUES (${cells.join(", ")})`,
          );
        };
        await insert("performance_accounts", FIGURES_ACCOUNT);
        for (const record of FIGURES_RECORDS)
          await insert("account_performance", record);
        for (const [key, value] of Object.entries(FIGURES_SETTINGS))
          await insert("app_settings", { key, value: JSON.stringify(value) });
        const stored = async () =>
          days(
            // As text: PostgreSQL's driver answers a date column with a Date.
            await db.rows(
              `SELECT "id", CAST("figures_through" AS TEXT) AS "figures_through" FROM "account_performance"`,
            ),
          );
        await db.migrate();
        expect(await stored()).toEqual(FIGURES_AFTER);
        await db.migrate();
        expect(await stored()).toEqual(FIGURES_AFTER);
      },
    );

    it("an account with an IRS limit stops following pay, and a second start changes none", async () => {
      await install(lineHashes);
      for (const account of SCALING_ACCOUNTS)
        await db.exec(
          `INSERT INTO "performance_accounts" (${Object.keys(account)
            .map((c) => `"${c}"`)
            .join(", ")}) VALUES (${Object.values(account)
            .map((v) => (typeof v === "string" ? `'${v}'` : String(v)))
            .join(", ")})`,
        );
      const stored = async () =>
        scalings(
          await db.rows(
            `SELECT "id", "contribution_scaling" FROM "performance_accounts" WHERE "id" > 200`,
          ),
        );
      await db.migrate();
      expect(await stored()).toEqual(SCALING_AFTER);
      await db.migrate();
      expect(await stored()).toEqual(SCALING_AFTER);
    });

    const placeOf = (tag: string) =>
      shippedEntries.findIndex((e) => e.tag === tag);
    /** A v0.11.3 install, then one at each tag from v0.12.3's last to the one before `tag`. */
    const startsBefore = (tag: string) =>
      [
        ["a v0.11.3 install", () => install(lineHashes)],
        ...shippedEntries
          .slice(placeOf(FIGURES_TAG) - 1, placeOf(tag))
          .map(
            (at) =>
              [
                `an install at ${at.tag}`,
                () => installThrough(placeOf(at.tag) + 1),
              ] as const,
          ),
      ] as const;

    it.each(startsBefore(GROWTH_TAG))(
      "%s: its profiles have no growth choice yet, whatever their Simulation ran on; an answer stays",
      async (_from, start) => {
        await start();
        await db.exec(
          `INSERT INTO "retirement_profiles" ("id", "name", "glide_path") VALUES (1, 'Example 1', 'default'), (2, 'Example 2', 'conservative'), (3, 'Example 3', 'moneyGuy')`,
        );
        const stored = async () =>
          (
            await db.rows(
              `SELECT "id", "growth_choice", "glide_path" FROM "retirement_profiles" ORDER BY "id"`,
            )
          ).map((r) => [r["growth_choice"], r["glide_path"]]);
        await db.migrate();
        expect(await stored()).toEqual([
          [null, "default"],
          [null, "conservative"],
          [null, "moneyGuy"],
        ]);
        await db.exec(
          `UPDATE "retirement_profiles" SET "growth_choice" = 'aggressive' WHERE "id" = 2`,
        );
        await db.migrate();
        expect(await stored()).toEqual([
          [null, "default"],
          ["aggressive", "conservative"],
          [null, "moneyGuy"],
        ]);
      },
    );

    async function addRows(tables: Record<string, Row[]>) {
      for (const [table, rows] of Object.entries(tables))
        for (const row of rows)
          await db.exec(
            `INSERT INTO "${table}" (${Object.keys(row)
              .map((c) => `"${c}"`)
              .join(", ")}) VALUES (${Object.values(row)
              .map((v) =>
                typeof v === "string"
                  ? `'${v}'`
                  : typeof v === "object" && v !== null
                    ? `'${JSON.stringify(v)}'`
                    : String(v),
              )
              .join(", ")})`,
          );
    }

    /** `tables`' settings rows with the columns this install has: a v0.11.3 one needs
     *  withdrawal_rate, and later tags drop it and return_after_retirement. */
    async function settingsRows(tables: Record<string, Row[]>) {
      const columns = (await db.columns()).get("retirement_settings")!;
      return tables["retirement_settings"]!.map((row) =>
        Object.fromEntries(
          Object.entries({ ...row, withdrawal_rate: "0.040000" }).filter(
            ([column]) => columns.includes(column),
          ),
        ),
      );
    }

    it.each(startsBefore(OLD_SHAPES_TAG))(
      "%s: each shape an older version saved becomes today's, what can't be read stays, and a second start changes none",
      async (_from, start) => {
        await start();
        await addRows({
          ...SPLIT_ROWS,
          retirement_settings: await settingsRows(SPLIT_ROWS),
          ...BASIS_ROWS,
          ...OLD_SHAPES_BEFORE,
        });
        await db.migrate();
        const after = await dump();
        expect(oldShapesShown(after.tables)).toEqual(OLD_SHAPES_AFTER);
        expect(splitsShown(after.tables)).toEqual(SPLITS.map(([, , a]) => a));
        expect(basisShown(after.tables)).toEqual(BASIS.map(([, , a]) => a));
        await db.migrate();
        expect(await dump()).toEqual(after);
      },
    );

    it.each(startsBefore(HELD_VALUES_TAG))(
      "%s: each value no save takes becomes the one it is read as, and a second start changes none",
      async (_from, start) => {
        await start();
        await addRows({
          ...HELD_VALUES_BEFORE,
          retirement_settings: await settingsRows(HELD_VALUES_BEFORE),
        });
        await db.migrate();
        const after = await dump();
        expect(heldValuesShown(after.tables)).toEqual(HELD_VALUES_AFTER);
        await db.migrate();
        expect(await dump()).toEqual(after);
      },
    );

    it.each(startsBefore(PORTFOLIO_TAG))(
      "%s: a retirement account marked Portfolio becomes Retirement money, and a second start changes none",
      async (_from, start) => {
        await start();
        await addRows(PORTFOLIO_BEFORE);
        await db.migrate();
        const after = await dump();
        expect(portfolioShown(after.tables)).toEqual(PORTFOLIO_AFTER);
        await db.migrate();
        expect(await dump()).toEqual(after);
      },
    );

    it("two matches on one job that would become one stop the upgrade, and nothing changes", async () => {
      await installThrough(placeOf(PORTFOLIO_TAG));
      await addRows(TWO_MATCHES);
      const before = await dump();
      await expect(db.migrate()).rejects.toThrow(
        /\(rows: contribution_accounts 301, 304\)\. Nothing was changed\./,
      );
      const after = await dump();
      for (const table of PORTFOLIO_TABLES)
        expect(after.tables[table]).toEqual(before.tables[table]);
      expect(after.tables[db.migrationsTable]).toEqual(
        before.tables[db.migrationsTable],
      );
    });

    it.each(startsBefore(HISTORY_TAG))(
      "%s: what only the Performance totals held becomes history rows, and a second start changes none",
      async (_from, start) => {
        await start();
        // The v0.11.3 household's own total would add a history row to the list.
        await db.exec(`DELETE FROM "annual_performance"`);
        await addRows(HISTORY_BEFORE);
        await db.migrate();
        const after = await dump();
        expect(historyShown(after.tables)).toEqual(HISTORY_AFTER);
        expect(
          totalsShown(after.tables["annual_performance_before_bridge"]),
        ).toEqual(totalsShown(HISTORY_BEFORE["annual_performance"]));
        expect(after.tables).not.toHaveProperty("annual_performance");
        await db.migrate();
        expect(await dump()).toEqual(after);
      },
    );

    it.each(startsBefore(CHANGES_TAG))(
      "%s: each household-wide change by year becomes every Retirement Profile's own, and a second start changes none",
      async (_from, start) => {
        await start();
        await addRows(CHANGES_BEFORE);
        await db.migrate();
        const after = await dump();
        expect(changesShown(after.tables)).toEqual(CHANGES_AFTER);
        await db.migrate();
        expect(await dump()).toEqual(after);
      },
    );

    it.each(startsBefore(HOME_TAG))(
      "%s: the home's values move off its loan, and a second start changes none",
      async (_from, start) => {
        await start();
        await addRows(HOME_BEFORE);
        await db.migrate();
        const after = await dump();
        expect(homeShown(after.tables)).toEqual(HOME_AFTER);
        const loanColumns = (await db.columns()).get("mortgage_loans");
        expect(loanColumns).not.toContain("property_value_purchase");
        await db.migrate();
        expect(await dump()).toEqual(after);
      },
    );

    it.each(startsBefore(ACTIVE_PROFILES_TAG))(
      "%s: the profiles the settings named become active on their own rows, and a second start changes none",
      async (_from, start) => {
        await start();
        await addRows(ACTIVE_BEFORE);
        for (const [key, id] of [
          ["active_contrib_profile_id", 852],
          ["active_salary_profile_id", 9999],
        ] as const)
          await db.exec(
            `UPDATE "app_settings" SET "value" = '${id}' WHERE "key" = '${key}'`,
          );
        await db.migrate();
        const active = async (table: string) =>
          (await db.rows(`SELECT "id" FROM "${table}" WHERE "is_active"`)).map(
            (r) => r["id"],
          );
        expect(await active("contribution_profiles")).toEqual([852]);
        // Its setting named no profile, so none was active before either.
        expect(await active("salary_profiles")).toEqual([]);
        // No setting: the plan ran on the first one.
        expect(await active("retirement_profiles")).toEqual([871]);
        for (const [table, other] of [
          ["contribution_profiles", 851],
          ["retirement_profiles", 872],
        ] as const)
          await expect(
            db.exec(
              `UPDATE "${table}" SET "is_active" = true WHERE "id" = ${other}`,
            ),
          ).rejects.toThrow(/unique/i);
        const after = await dump();
        await db.migrate();
        expect(await dump()).toEqual(after);
      },
    );

    it("a Performance total that can't be worked out again stops the upgrade, and nothing changes", async () => {
      await installThrough(placeOf(HISTORY_TAG));
      await addRows(NOT_A_NUMBER);
      const before = await dump();
      await expect(db.migrate()).rejects.toThrow(REFUSED);
      expect(await dump()).toEqual(before);
    });

    it("what nothing reads goes from stored rows, and a second start changes none", async () => {
      await installThrough(placeOf(DROP_UNREAD_TAG));
      await addRows(unreadAsText());
      await db.migrate();
      const after = await dump();
      expect(unreadShown(after.tables)).toEqual(UNREAD_AFTER);
      await db.migrate();
      expect(await dump()).toEqual(after);
    });

    it("each household keeps the running strategy's Social Security choice, and a second start changes none", async () => {
      await installThrough(placeOf(ONE_VALUE_TAG));
      const settings = (id: number, strategy: string) => ({
        id,
        person_id: 1,
        profile_id: id,
        annual_inflation: "0.03",
        withdrawal_strategy: strategy,
        cp_ss_in_amount: true,
        vpw_ss_in_amount: false,
      });
      await addRows({
        people: [
          {
            id: 1,
            name: "Example",
            date_of_birth: "1980-01-01",
            is_primary_user: true,
          },
        ],
        retirement_profiles: [
          { id: 901, name: "One" },
          { id: 902, name: "Two" },
          { id: 903, name: "Three" },
        ],
        retirement_settings: [
          settings(901, "constant_percentage"),
          settings(902, "vpw"),
          settings(903, "fixed"),
        ],
      });
      const choices = async () =>
        (
          await db.rows(
            `SELECT "ss_in_amount" FROM "retirement_settings" WHERE "id" > 900 ORDER BY "id"`,
          )
        ).map((r) => Boolean(r["ss_in_amount"]));
      await db.migrate();
      expect(await choices()).toEqual([true, false, false]);
      await db.exec(
        `UPDATE "retirement_settings" SET "ss_in_amount" = false WHERE "id" = 901`,
      );
      await db.migrate();
      expect(await choices()).toEqual([false, false, false]);
    });

    it("a couple's profile keeps the settings its plan reads, and a second start changes none", async () => {
      await installThrough(placeOf(ONE_SETTINGS_ROW_TAG));
      const person = (id: number, primary: boolean) => ({
        id,
        name: `Example ${id}`,
        date_of_birth: "1980-01-01",
        is_primary_user: primary,
      });
      const settings = (id: number, personId: number, inflation: string) => ({
        id,
        person_id: personId,
        profile_id: 901,
        annual_inflation: inflation,
      });
      await addRows({
        people: [person(901, false), person(902, true)],
        retirement_profiles: [{ id: 901, name: "One" }],
        retirement_settings: [
          settings(901, 901, "0.02"),
          settings(902, 902, "0.04"),
        ],
      });
      await db.migrate();
      const after = await dump();
      expect(
        (after.tables["retirement_settings"] ?? []).map((r) => [
          r["id"],
          Number(r["annual_inflation"]),
        ]),
      ).toEqual([[902, 0.04]]);
      await db.migrate();
      expect(await dump()).toEqual(after);
    });

    /** One budget line per category, and Settings' stored mapping. */
    async function addBudget(stored: string | null) {
      await db.exec(
        `INSERT INTO "budget_profiles" ("id", "name", "column_labels") VALUES (4, 'Example', '["Standard"]')`,
      );
      for (const [i, category] of CATEGORIES.entries())
        await db.exec(
          `INSERT INTO "budget_items" ("id", "profile_id", "category", "subcategory", "amounts") VALUES (${i + 1}, 4, '${category}', 'Line ${i + 1}', '[100]')`,
        );
      if (stored !== null)
        await db.exec(
          `INSERT INTO "app_settings" ("key", "value") VALUES ('living_cost_mapping', '${stored}')`,
        );
    }
    const countsAs = async () =>
      Object.fromEntries(
        (
          await db.rows(`SELECT "category", "counts_as" FROM "budget_items"`)
        ).map((r) => [r["category"], r["counts_as"]]),
      );

    it.each(
      startsBefore(COUNTS_AS_TAG).flatMap(([from, start]) =>
        COUNTS_AS_CASES.map(
          ([name, stored, after]) =>
            [from, name, start, stored, after] as const,
        ),
      ),
    )(
      "%s: its budget lines say what they count as: %s",
      async (_from, _name, start, stored, after) => {
        await start();
        await addBudget(stored);
        await db.migrate();
        expect(await countsAs()).toEqual(after);
        // A line left unsorted after the upgrade stays unsorted.
        await db.exec(`UPDATE "budget_items" SET "counts_as" = NULL`);
        await db.migrate();
        expect(new Set(Object.values(await countsAs()))).toEqual(
          new Set([null]),
        );
      },
    );

    it("a v0.11.3 install moves onto the journal, backed up, every row kept; a second start changes nothing", async () => {
      await install(lineHashes);
      const before = await dump();
      await db.migrate();
      expect(await recorded()).toEqual(hashes());
      const after = await dump();
      const { [MIGRATIONS]: _record, ...household } = after.tables;
      // Its one Performance total is closed with no account behind it: a history row, a close record
      // and a kept copy.
      const {
        performance_history: history,
        annual_performance_before_bridge: kept,
        year_close_records: closes,
        ...rest
      } = household;
      const {
        performance_history: _history,
        year_close_records: _closes,
        annual_performance_before_bridge: _kept,
        app_settings,
        contribution_profiles,
        salary_profiles,
        ...left
      } = asJournalLeaves(before.tables);
      // The active-profile tag marks the profiles its settings named, and renames those settings.
      // A boolean as this database returns one.
      const [as] = await db.rows(`SELECT true AS "yes", false AS "no"`);
      const marked = (rows: Row[]) =>
        rows.map((r) => ({
          ...r,
          is_active: r["id"] === 1 ? as!["yes"] : as!["no"],
        }));
      expect(rest).toEqual({
        ...left,
        app_settings: app_settings!.map((r) =>
          String(r["key"]).startsWith("active_")
            ? { ...r, key: `converted_${String(r["key"])}` }
            : r,
        ),
        contribution_profiles: marked(contribution_profiles!),
        salary_profiles: marked(salary_profiles!),
      });
      expect(historyShown({ performance_history: history! })).toEqual([
        ["2024 HSA", [100, 20, 5, 125, 0], null, [0, 0, 0]],
      ]);
      expect(closes).toEqual([
        expect.objectContaining({ year: 2024, record: null }),
      ]);
      expect(totalsShown(kept)).toEqual(
        totalsShown(before.tables["annual_performance"]),
      );
      expect(db.backups()).toHaveLength(1);
      await db.migrate();
      expect(await dump()).toEqual(after);
      expect(db.backups()).toHaveLength(1);
    });

    it.each([
      ["null", "null"],
      ["0", "0"],
      ["no row", null],
    ])(
      "a v0.11.3 household with no active profile (%s) keeps its choice",
      async (_, value) => {
        await install(lineHashes);
        await db.exec(`DELETE FROM "app_settings" WHERE "key" LIKE 'active_%'`);
        for (const key of [
          "active_salary_profile_id",
          "active_contrib_profile_id",
        ])
          if (value !== null)
            await db.exec(
              `INSERT INTO "app_settings" ("key", "value") VALUES ('${key}', '${value}')`,
            );
        await db.migrate();
        expect(
          await db.rows(
            `SELECT "id" FROM "contribution_profiles" WHERE "is_active" UNION ALL SELECT "id" FROM "salary_profiles" WHERE "is_active"`,
          ),
        ).toEqual([]);
      },
    );

    it.each(
      sampleJournalPoints(
        shippedEntries.slice(1).map((e) => [e.tag, e.idx] as const),
        `${db.folder} cleared-record recovery`,
      ),
    )("a record cleared at %s recovers", async (_tag, idx) => {
      await installThrough(idx + 1);
      await db.exec(HOUSEHOLD[0]!);
      await db.exec(`DELETE FROM ${db.migrationsTable}`);
      await db.migrate();
      expect(await recorded()).toEqual(hashes());
      expect(await db.rows(`SELECT name FROM "people"`)).toEqual([
        { name: "Alex" },
      ]);
      expect(db.backups()).toHaveLength(1);
    });

    it("an install past the baseline with a cleared record recovers", async () => {
      addTag(DROP_PART_D, dropsPartD);
      await db.migrate();
      for (const sql of HOUSEHOLD.slice(0, 2)) await db.exec(sql);
      const before = await dump();
      await db.exec(`DELETE FROM ${db.migrationsTable}`);
      await db.migrate();
      expect(await recorded()).toEqual(hashes());
      const after = await dump();
      delete before.tables[MIGRATIONS];
      delete after.tables[MIGRATIONS];
      expect(after).toEqual(before);
      expect(db.backups()).toHaveLength(1);
    });

    it("a cleared record is labelled by its columns, never by a later tag that only converts data", async () => {
      const dropTag = addTag(DROP_PART_D, dropsPartD);
      await db.migrate();
      addInventedTag(db.folder, "-- Data only.", undefined, "9999_data_only");
      const columns = new Map(
        [...(await db.columns())].map(([table, c]) => [table, new Set(c)]),
      );
      const label = schemaLabel(
        { entries: entries() },
        db.folder,
        new Set(),
        columns,
        crypto,
      );
      expect(label).toBe(dropTag);
    });

    it("an install on this journal whose baseline hash differs recovers", async () => {
      addTag(DROP_PART_D, dropsPartD);
      await db.migrate();
      await db.exec(HOUSEHOLD[0]!);
      await db.exec(`DELETE FROM ${db.migrationsTable}`);
      await record(["an-edited-baseline", ...hashes().slice(1)]);
      await db.migrate();
      expect(await recorded()).toEqual(hashes());
      expect(await db.rows(`SELECT name FROM "people"`)).toEqual([
        { name: "Alex" },
      ]);
    });

    it.each([
      ["v0.11.3's", lineHashes],
      ["this journal's", null],
    ])(
      "an empty database that kept %s record starts fresh, twice",
      async (_, kept) => {
        if (kept) {
          await installThrough(1);
          await db.exec(`DELETE FROM ${db.migrationsTable}`);
          await record(kept);
        } else await db.migrate();
        for (const table of (await db.columns()).keys())
          if (table !== MIGRATIONS)
            await db.exec(
              db.folder === "drizzle"
                ? `DROP TABLE IF EXISTS "${table}" CASCADE`
                : `DROP TABLE IF EXISTS "${table}"`,
            );
        await db.migrate();
        expect(await recorded()).toEqual(hashes());
        await db.migrate();
        expect(await recorded()).toEqual(hashes());
      },
    );
  });

  describe("a failed upgrade from v0.11.3 leaves the database as it was, its record included", () => {
    const expectUnchanged = async (message: RegExp) => {
      const before = await dump();
      await expect(db.migrate()).rejects.toThrow(message);
      expect(await dump()).toEqual(before);
      expect((await recorded()).sort()).toEqual([...lineHashes].sort());
    };

    it("a new tag's statement fails", async () => {
      addTag(
        `${DROP_PART_D}--> statement-breakpoint\nUPDATE "no_such_table" SET "a" = 1;`,
        dropsPartD,
      );
      await install(lineHashes);
      await expectUnchanged(/no_such_table/);
    });

    it("a new tag creates what exists: only the baseline may skip that", async () => {
      addTag(`ALTER TABLE "people" ADD COLUMN "name" text;`);
      await install(lineHashes);
      await expectUnchanged(/duplicate column|already exists/);
    });

    it("a new tag leaves the schema short of its snapshot", async () => {
      addTag(DROP_PART_D);
      await install(lineHashes);
      await expectUnchanged(/incomplete \(missing people\.medicare_part_d/);
    });

    it("the install lacks a baseline column, named", async () => {
      await install(lineHashes);
      await db.exec(`ALTER TABLE "people" DROP COLUMN "medicare_part_d"`);
      await expectUnchanged(/incomplete \(missing people\.medicare_part_d/);
    });
  });

  describe("installs it refuses, untouched and with no backup", () => {
    const through = (tag: string) =>
      lineHashes.slice(0, Object.values(db.squashed.line).indexOf(tag) + 1);

    it.each([
      "0000_v9_initial_schema",
      "0032_v0112_part_d",
      "0047_v0113_published_mixes",
    ])("a record that ends at %s is an older release, by name", async (tag) => {
      await install(through(tag));
      await expectRefused(
        new RegExp(
          `older Ledgr \\(schema ${tag}\\)\\. This release upgrades from v0\\.11\\.3 only: start Ledgr v0\\.11\\.3 once`,
        ),
      );
    });

    it("a release before v0.9 is an older release, by name", async () => {
      const [hash, tag] = Object.entries(db.squashed.older).at(0)!;
      await install([hash, "another-old-migration"]);
      await expectRefused(
        new RegExp(
          `older Ledgr \\(schema ${tag}\\).*asks for an earlier release, start that one first`,
        ),
      );
    });

    it("v0.11.3's record beside this journal's, from a backup restored over a newer database", async () => {
      await db.migrate();
      await db.exec(HOUSEHOLD[0]!);
      await record(lineHashes);
      await expectRefused(/mixes this release with an older one/);
    });

    it("a cleared record at the baseline's schema, which any v0.11 release can hold", async () => {
      addTag(DROP_PART_D, dropsPartD);
      await install([]);
      await expectRefused(/record is incomplete.*start Ledgr v0\.11\.3 once/);
    });

    it("a record with a gap", async () => {
      await install(lineHashes.filter((_, i) => i !== 40));
      await expectRefused(/record is incomplete.*start Ledgr v0\.11\.3 once/);
    });

    it("a record with an edited migration", async () => {
      await install([...lineHashes.slice(0, -1), "an-edited-migration"]);
      await expectRefused(
        /doesn't know the version that last used this database\. If it was a newer Ledgr, start that version again\..*Only if the database is from before v0\.11\.3: start Ledgr v0\.11\.3 once/,
      );
    });

    it("v0.11.3's record and one more, never sent to v0.11.3, which refuses it too", async () => {
      await install([...lineHashes, "one-more"]);
      await expectRefused(
        /^This database records 1 migration\(s\) no release this Ledgr knows has\. Restore the pre-upgrade backup, or run the image that last used this database\./,
      );
    });

    it("a newer release's database", async () => {
      await db.migrate();
      await db.exec(HOUSEHOLD[0]!);
      await record(["a-newer-release"]);
      await expectRefused(/^This database was upgraded by a newer Ledgr/);
    });
  });
}
