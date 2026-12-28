/**
 * The gate's path → tests map (scripts/gate-tests.json), read by
 * scripts/gate.sh. The gate passes only .ts and .tsx files to `vitest
 * related`, so a staged doc, tax-data file, migration or JSON file picks its
 * tests here.
 *
 * Usage: pnpm -s tsx scripts/gate-tests.ts <staged path>…
 * Prints each picked test file once, sorted, one per line. No output: no
 * rule matches. Reads files only.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

export const MAP_FILE = "scripts/gate-tests.json";

export interface GateTestRule {
  why: string;
  paths: string[];
  tests: string[];
}

export interface GateTestMap {
  rules: GateTestRule[];
  unmapped: { why: string; paths: string[] }[];
}

/** The map's shape is checked by tests/lint/gate-tests.test.ts. */
export function readGateTestMap(root: string): GateTestMap {
  const map: GateTestMap = JSON.parse(
    fs.readFileSync(path.join(root, MAP_FILE), "utf8"),
  );
  return map;
}

export function matchesAny(file: string, globs: string[]): boolean {
  return globs.some((glob) => path.matchesGlob(file, glob));
}

/** A test entry's files: the file, a folder's test files, or a glob's. */
export function expandTestEntry(entry: string, root: string): string[] {
  const full = path.join(root, entry);
  const globs =
    fs.existsSync(full) && fs.statSync(full).isDirectory()
      ? [`${entry}/**/*.test.ts`, `${entry}/**/*.test.tsx`]
      : [entry];
  return fs
    .globSync(globs, { cwd: root })
    .map((f) => f.split(path.sep).join("/"));
}

/** The test files the map picks for the staged paths, each once, sorted. */
export function pickMappedTests(
  map: GateTestMap,
  staged: string[],
  root: string,
): string[] {
  const picked = new Set<string>();
  for (const rule of map.rules) {
    if (!staged.some((file) => matchesAny(file, rule.paths))) continue;
    for (const entry of rule.tests)
      for (const file of expandTestEntry(entry, root)) picked.add(file);
  }
  return [...picked].sort();
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const root = process.cwd();
  for (const file of pickMappedTests(
    readGateTestMap(root),
    process.argv.slice(2),
    root,
  ))
    console.log(file);
}
