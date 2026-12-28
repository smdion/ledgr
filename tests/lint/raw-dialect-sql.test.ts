/**
 * Raw SQL runs through `lib/db/compat.ts`, so it works on both dialects
 * (RULES: SQLite and PostgreSQL are equally supported).
 *
 *   A. Outside the database layer, nothing runs raw SQL itself:
 *      `.execute(` exists only on PostgreSQL and `.all(sql…)` /
 *      `.run(sql…)` / `.get(sql…)` only on SQLite; `queryRaw` and
 *      `execRaw` pick the dialect at call time.
 *   B. SQL only one dialect understands (`PRAGMA`, `pg_…`, a `::type`
 *      cast, `jsonb`, `ILIKE`, `strftime`, `json_extract`) sits only in a
 *      file that branches on the dialect (`isPostgres()`).
 *   C. A database sum goes through `moneySum` (SQLite's `sum()` reads
 *      decimal text as floats), so no other file writes `sum(` in SQL.
 *
 * The database layer itself is exempt: `compat.ts`, the per-dialect schema
 * folders (`lib/db/pg/`, `lib/db/sqlite/`) and the migrator
 * (`lib/db/migrate/`), which is dialect-aware by design. The other
 * exceptions are listed with their reasons and may only shrink.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const SRC = path.resolve(__dirname, "../../src");

const DATABASE_LAYER = [
  "lib/db/compat.ts",
  "lib/db/pg/",
  "lib/db/sqlite/",
  "lib/db/migrate/",
];

/** Files that run raw SQL themselves, each with its reason. */
const RUNS_RAW_SQL: Record<string, string> = {
  "server/services/demo/demo-schema.ts":
    "demo schemas exist only on PostgreSQL (DEMO_ONLY installs)",
};

const RUNS_RAW = /\.execute\(|\.(?:all|run|get)\(\s*sql[`.]/;
const ONE_DIALECT =
  /\bPRAGMA\b|\bpg_[a-z_]+|::[a-z][a-z0-9_]*\b|\bjsonb\b|\bILIKE\b|\bstrftime\(|\bjson_extract\(/;
/** An `sql` template (typed `sql<T>` too), or a `sql.raw(…)` string in any quotes. */
const SQL_TEXT =
  /\bsql(?:<[^`]*?>)?(?:`([^`]*)`|\.raw\(\s*(?:`([^`]*)`|"([^"]*)"|'([^']*)'))/g;

/** The SQL text of every `sql` template and `sql.raw(…)` string in `body`. */
const sqlTexts = (body: string) =>
  [...body.matchAll(SQL_TEXT)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4] ?? "");

function* sources(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* sources(full);
    else if (/\.tsx?$/.test(e.name)) yield full;
  }
}

function files(): { rel: string; text: string }[] {
  return [...sources(SRC)]
    .map((f) => ({
      rel: path.relative(SRC, f).split(path.sep).join("/"),
      text: fs.readFileSync(f, "utf8"),
    }))
    .filter(({ rel }) => !DATABASE_LAYER.some((d) => rel.startsWith(d)));
}

/** The file's text without line comments and block comments. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** A: the file runs raw SQL itself. */
const runsRaw = (text: string) => RUNS_RAW.test(code(text));

/** B: the file holds one dialect's SQL and doesn't branch on the dialect. */
function unbranchedDialect(text: string): boolean {
  const body = code(text);
  const oneDialect = sqlTexts(body).some((t) => ONE_DIALECT.test(t));
  return oneDialect && !/\bisPostgres\(/.test(body);
}

describe("raw SQL goes through lib/db/compat.ts", () => {
  it("A. nothing outside the database layer runs raw SQL itself", () => {
    const running = files()
      .filter(({ text }) => runsRaw(text))
      .map(({ rel }) => rel);
    expect(
      running.filter((r) => !(r in RUNS_RAW_SQL)),
      "run raw SQL with queryRaw/execRaw from lib/db/compat.ts",
    ).toEqual([]);
    expect(
      Object.keys(RUNS_RAW_SQL).filter((r) => !running.includes(r)),
      "no longer runs raw SQL: remove it from RUNS_RAW_SQL",
    ).toEqual([]);
  });

  it("B. one dialect's SQL sits only in a file that branches on the dialect", () => {
    const unbranched = files()
      .filter(
        ({ rel, text }) => unbranchedDialect(text) && !(rel in RUNS_RAW_SQL),
      )
      .map(({ rel }) => rel);
    expect(unbranched).toEqual([]);
  });

  it("A's finder catches planted raw SQL and passes compat's helpers", () => {
    expect(runsRaw("await db.execute(sql`select 1`);")).toBe(true);
    expect(runsRaw("db.all(sql`select 1`);")).toBe(true);
    expect(runsRaw("db.run(sql.raw('vacuum'));")).toBe(true);
    expect(runsRaw("await queryRaw(db, sql`select 1`);")).toBe(false);
    expect(runsRaw("// db.execute(sql`select 1`)")).toBe(false);
  });

  it("B's finder catches one dialect's SQL with no isPostgres() branch", () => {
    expect(unbranchedDialect("sql`SELECT amount::numeric FROM t`")).toBe(true);
    expect(unbranchedDialect("sql.raw('PRAGMA foreign_keys = ON')")).toBe(true);
    expect(unbranchedDialect("sql`SELECT * FROM t WHERE n ILIKE ${q}`")).toBe(
      true,
    );
    expect(
      unbranchedDialect(
        "isPostgres() ? sql`SELECT a::int` : sql`SELECT CAST(a AS INT)`",
      ),
    ).toBe(false);
    expect(unbranchedDialect("sql`SELECT a FROM t`")).toBe(false);
  });

  it("C. a database sum goes through moneySum: no sum( in SQL text, no sum helper from drizzle-orm", () => {
    const summing = files()
      .filter(({ text }) => sumsInSql(code(text)))
      .map(({ rel }) => rel);
    expect(summing, "sum a money column with moneySum").toEqual([]);
  });

  it("C's finder catches a planted sum and passes moneySum's callers", () => {
    expect(sumsInSql("const q = sql`sum(${t.amount})`;")).toBe(true);
    expect(sumsInSql("db.select({ n: sql<number>`SUM( amount )` })")).toBe(
      true,
    );
    expect(sumsInSql("sql<Record<string, number>>`sum(x)`")).toBe(true);
    expect(sumsInSql('sql.raw("SELECT sum(amount) FROM t")')).toBe(true);
    expect(sumsInSql("sql.raw('SELECT SUM(amount) FROM t')")).toBe(true);
    expect(sumsInSql('import { eq, sum } from "drizzle-orm";')).toBe(true);
    expect(sumsInSql('import { sumDistinct } from "drizzle-orm";')).toBe(true);
    expect(sumsInSql('import * as orm from "drizzle-orm"; orm.sum(x);')).toBe(
      true,
    );
    expect(sumsInSql("total: moneySum(schema.portfolioAccounts.amount)")).toBe(
      false,
    );
    expect(sumsInSql("const total = sum(values);")).toBe(false);
  });
});

/** A `sum(` in SQL text, or drizzle-orm's `sum`/`sumDistinct` imported by name or
 *  called through a namespace import. */
function sumsInSql(body: string): boolean {
  const inSql = sqlTexts(body).some((t) => /\bsum\s*\(/i.test(t));
  const imported = [
    ...body.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']drizzle-orm["']/g),
  ].some((m) => /\bsum(?:Distinct)?\b/.test(m[1]!));
  const namespace = [
    ...body.matchAll(/import\s*\*\s*as\s+(\w+)\s+from\s*["']drizzle-orm["']/g),
  ].some((m) => new RegExp(`\\b${m[1]}\\.sum(?:Distinct)?\\(`).test(body));
  return inSql || imported || namespace;
}
