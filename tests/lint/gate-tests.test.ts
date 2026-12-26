/**
 * The gate's path → tests map (scripts/gate-tests.json): its entries exist,
 * every file in SCOPE is mapped or named as unmapped, and a CALCULATIONS
 * edit picks the chat-docs and writing tests.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  expandTestEntry,
  matchesAny,
  pickMappedTests,
  readGateTestMap,
  type GateTestMap,
} from "../../scripts/gate-tests";

const ROOT = path.resolve(__dirname, "../..");
const map = readGateTestMap(ROOT);
const TEST_FILE = /\.test\.tsx?$/;

/** Docs, data, migrations, JSON, snapshots, hooks, workflows and package
 *  files: the kinds the map covers. Each file here is mapped or unmapped. */
const SCOPE = [
  "docs/**",
  "CLAUDE.md",
  "CONTRIBUTING.md",
  "tax-data/**",
  "reference-data/**",
  "drizzle/**",
  "drizzle-sqlite/**",
  "scripts/constraints/*",
  "scripts/*.sh",
  "scripts/**/*.json",
  "src/**/*.json",
  "src/**/*.md",
  "tests/**/*.json",
  "tests/**/*.gz",
  "tests/**/*.snap",
  ".claude/hooks/*",
  ".github/workflows/**",
  "package.json",
  "Dockerfile",
  ".nvmrc",
  "readings-gaps.json",
  "size-baseline.json",
];

function inScope(): string[] {
  return fs
    .globSync(SCOPE, {
      cwd: ROOT,
      exclude: (f) => path.basename(f) === "node_modules",
    })
    .map((f) => f.split(path.sep).join("/"))
    .filter((f) => fs.statSync(path.join(ROOT, f)).isFile());
}

const TINY: GateTestMap = {
  rules: [
    {
      why: "a planted rule",
      paths: ["docs/CALCULATIONS.md"],
      tests: ["tests/lint/writing.test.ts", "tests/lint/answer-key.test.ts"],
    },
    {
      why: "a second planted rule, matching the same path and sharing a test",
      paths: ["docs/*.md"],
      tests: [
        "tests/lint/writing.test.ts",
        "tests/lint/abbreviation-carve-outs.test.ts",
      ],
    },
  ],
  unmapped: [],
};

describe("scripts/gate-tests.json", () => {
  it("gives every rule a reason, paths and tests", () => {
    for (const rule of map.rules) {
      expect(rule.why.length, JSON.stringify(rule)).toBeGreaterThan(0);
      expect(rule.paths.length, rule.why).toBeGreaterThan(0);
      expect(rule.tests.length, rule.why).toBeGreaterThan(0);
    }
    for (const entry of map.unmapped)
      expect(entry.why.length, entry.paths.join()).toBeGreaterThan(0);
  });

  it("names only test entries that pick existing test files", () => {
    const empty = map.rules.flatMap((rule) =>
      rule.tests.filter((entry) => {
        const files = expandTestEntry(entry, ROOT);
        return (
          files.length === 0 || files.some((file) => !TEST_FILE.test(file))
        );
      }),
    );
    expect(empty).toEqual([]);
  });

  it("names only path globs that match a file", () => {
    const stale = [...map.rules, ...map.unmapped]
      .flatMap((rule) => rule.paths)
      .filter(
        (glob) =>
          !fs
            .globSync(glob, { cwd: ROOT })
            .some((f) => fs.statSync(path.join(ROOT, f)).isFile()),
      );
    expect(stale).toEqual([]);
  });

  it("maps or names every file in scope", () => {
    const all = [...map.rules, ...map.unmapped].flatMap((rule) => rule.paths);
    const missing = inScope().filter((file) => !matchesAny(file, all));
    expect(missing).toEqual([]);
  });

  it("picks the chat-docs and writing tests for a CALCULATIONS or chat-docs edit", () => {
    for (const staged of [
      "docs/CALCULATIONS.md",
      "src/server/tools/generated/chat-docs.json",
    ]) {
      const picked = pickMappedTests(map, [staged], ROOT);
      expect(picked, staged).toContain(
        "tests/server/tools/explain-ledgr.test.ts",
      );
      expect(picked, staged).toContain("tests/lint/writing.test.ts");
    }
  });

  it("picks a folder's test files, and nothing for an unmapped path", () => {
    const picked = pickMappedTests(
      map,
      ["tax-data/us-federal/2027.json"],
      ROOT,
    );
    expect(picked).toContain("tests/tax-data/irs-published.test.ts");
    expect(picked.every((file) => TEST_FILE.test(file))).toBe(true);
    expect(
      pickMappedTests(map, ["src/lib/pure/tax/brackets.ts"], ROOT),
    ).toEqual([]);
  });

  it("picks each file once, sorted, when two planted rules match one path", () => {
    expect(pickMappedTests(TINY, ["docs/CALCULATIONS.md"], ROOT)).toEqual([
      "tests/lint/abbreviation-carve-outs.test.ts",
      "tests/lint/answer-key.test.ts",
      "tests/lint/writing.test.ts",
    ]);
    expect(pickMappedTests(TINY, ["CLAUDE.md"], ROOT)).toEqual([]);
  });

  it("is read by the repo's gate", () => {
    expect(fs.readFileSync(path.join(ROOT, "scripts/gate.sh"), "utf8")).toMatch(
      /^[^#\n]*\btsx scripts\/gate-tests\.ts\b/m,
    );
  });
});
