/**
 * Every mutation on the app router is called by a test that runs it on a
 * real database (SQLite here; CI's PostgreSQL job runs the same router
 * files on PostgreSQL). A write path no household uses broke unseen before:
 * `performance.finalizeYear` failed on SQLite for 209 days.
 *
 * "Called" is read from the source of the real-database test folders
 * (`caller.<path>(`, whitespace ignored), not from the component tests,
 * which mock tRPC. A call that is only the subject of an
 * `expect(…).rejects` doesn't count: its write never runs. A mutation
 * added without a test fails here; one listed
 * in NOT_YET_CALLED that a test now calls fails too, so the list only
 * shrinks.
 */
import "./setup-mocks";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

/** Folders whose tests run procedures on a real database. */
const REAL_DB_DIRS = [
  "routers",
  "baseline",
  "server",
  "integration",
  "db",
  "demo",
];

/** Mutations no real-database test calls yet, each with its reason. */
const NOT_YET_CALLED: Record<string, string> = {};

function* sources(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* sources(full);
    else if (/\.tsx?$/.test(e.name)) yield full;
  }
}

/** Index of the `)` that closes the `(` at `open`, or -1. */
function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return i;
  }
  return -1;
}

/** `expect(` (or `expect(()=>` / `expect(async()=>`) just before a call
 *  chain: the chain is the expectation's subject. */
const EXPECT_OPEN = /expect\((?:(?:async)?\(\)=>)?$/;

/**
 * Whether the whitespace-free test text runs `<path>` for its result: a
 * `.path(` call that isn't the subject of an `expect(…).rejects`. A
 * mutation called only to see it refused never runs its write.
 */
function runsMutation(text: string, mutationPath: string): boolean {
  const needle = `.${mutationPath}(`;
  for (let at = text.indexOf(needle); at !== -1;) {
    const open = at + needle.length - 1;
    let start = at;
    while (start > 0 && /[\w.$?!]/.test(text[start - 1]!)) start--;
    const close = closingParen(text, open);
    const refused =
      close !== -1 &&
      EXPECT_OPEN.test(text.slice(Math.max(0, start - 20), start)) &&
      /^,?\)\.rejects/.test(text.slice(close + 1, close + 11));
    if (!refused) return true;
    at = text.indexOf(needle, open);
  }
  return false;
}

function realDbTestText(): string {
  const tests = path.resolve(__dirname, "..");
  return REAL_DB_DIRS.flatMap((d) => [...sources(path.join(tests, d))])
    .filter((f) => f !== __filename)
    .map((f) => fs.readFileSync(f, "utf8").replace(/\s+/g, ""))
    .join("\n");
}

async function mutationPaths(): Promise<string[]> {
  const { appRouter } = await import("@/server/routers");
  const procedures: Record<string, unknown> = appRouter._def.procedures;
  return Object.entries(procedures)
    .filter(
      ([, p]) => (p as { _def: { type: string } })._def.type === "mutation",
    )
    .map(([p]) => p)
    .sort();
}

describe("every mutation runs on a real database", () => {
  it("each is called by a real-database test, or listed as not yet", async () => {
    const text = realDbTestText();
    const called = (p: string) => runsMutation(text, p);
    const paths = await mutationPaths();
    expect(paths.length).toBeGreaterThan(100);
    expect(
      paths.filter((p) => !called(p) && !(p in NOT_YET_CALLED)),
      "a mutation no real-database test calls: add a router test that runs it",
    ).toEqual([]);
    expect(
      Object.keys(NOT_YET_CALLED).filter((p) => called(p)),
      "now called by a test: remove it from NOT_YET_CALLED",
    ).toEqual([]);
    expect(
      Object.keys(NOT_YET_CALLED).filter((p) => !paths.includes(p)),
      "no longer a mutation: remove it from NOT_YET_CALLED",
    ).toEqual([]);
  }, 60_000);
});

describe("what counts as running a mutation (planted test text)", () => {
  const plant = (src: string) => src.replace(/\s+/g, "");

  it("a call awaited for its result runs it", () => {
    expect(
      runsMutation(plant("await ctx.caller.a.save({ id: 1 });"), "a.save"),
    ).toBe(true);
  });

  it("a call that is only the subject of expect(…).rejects doesn't", () => {
    for (const src of [
      "await expect(ctx.caller.a.save({ id: (1) })).rejects.toThrow(X);",
      "await expect(() => caller.a.save(input)).rejects.toThrow();",
      "await expect(async () => caller.a.save(input)).rejects.toMatchObject({});",
      "await expect(\n  caller.a.save({\n    id: 1,\n  }),\n).rejects.toThrow(X);",
    ])
      expect(runsMutation(plant(src), "a.save"), src).toBe(false);
  });

  it("one call for its result beside a refused one runs it", () => {
    const src = plant(
      "await expect(caller.a.save(bad)).rejects.toThrow(); await caller.a.save(good);",
    );
    expect(runsMutation(src, "a.save")).toBe(true);
  });

  it("a resolves expectation runs it", () => {
    expect(
      runsMutation(
        plant("await expect(caller.a.save(x)).resolves.toBe(1);"),
        "a.save",
      ),
    ).toBe(true);
  });
});
