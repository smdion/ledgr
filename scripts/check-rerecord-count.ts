/**
 * A figure commit says how many recorded figures it moved, and this checks
 * the number (CI blocks on it). For each commit in the range that carries
 * `Baseline-rerecord:`, scripts/baseline-diff.ts measures the commit
 * against its parent over the four recorded folders. Then:
 *
 *   - every count line in its body ("N figure(s) moved in M baseline
 *     file(s) since <rev>.") must say that commit's N;
 *   - a commit whose every `Baseline-rerecord:` item is `none` must move
 *     no figure.
 *
 * A later commit in the range can state one commit's true count with
 * `Rerecord-count: <full sha> N figure(s), <reason>`. That number is then
 * the one checked, so a false one still fails.
 *
 * check-commit owns the trailer's form and when a count line is required;
 * a merge is not checked (its branch's commits are).
 *
 *   tsx scripts/check-rerecord-count.ts --range "$(git merge-base origin/main HEAD)..HEAD"
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { countLine, measure, type Measure } from "./baseline-diff";
import {
  BASELINE_COUNT,
  parseMessage,
  rerecordItems,
  trailerValues,
  type Git,
} from "./check-commit";

const CORRECTED_COUNT = /^([0-9a-f]{40}) (\d+) figure\(s\), \S/;

/** The counts a message states for other commits: each full sha and its N. */
export function correctedCounts(raw: string): { sha: string; count: number }[] {
  return trailerValues(raw, "Rerecord-count").flatMap((value) => {
    const [, sha, count] = CORRECTED_COUNT.exec(value) ?? [];
    return sha ? [{ sha, count: Number(count) }] : [];
  });
}

/** The figure counts a commit body states, in order. */
export function statedCounts(raw: string): number[] {
  const every = new RegExp(BASELINE_COUNT.source, "g");
  return [...raw.matchAll(every)].map((m) => Number(m[1]));
}

/**
 * What is wrong with one commit's stated count, given what it moved.
 * `corrected`: the counts later commits state for it, read in place of its own.
 */
export function countProblems(
  raw: string,
  moved: Measure,
  corrected: number[] = [],
): string[] {
  const items = rerecordItems(parseMessage(raw));
  if (items.length === 0) return [];
  const n = moved.changes.length;
  if (corrected.length > 0)
    return corrected
      .filter((count) => count !== n)
      .map(
        (count) =>
          `a later Rerecord-count: says ${count} figure(s), but the commit moves ${n} (${countLine(moved, "its parent")})`,
      );
  const problems: string[] = [];
  if (items.every((id) => id === "none") && n > 0)
    problems.push(
      `Baseline-rerecord: says none, but the commit moves ${n} figure(s) in ${moved.files} baseline file(s)`,
    );
  for (const stated of new Set(statedCounts(raw)))
    if (stated !== n)
      problems.push(
        `its count line says ${stated} figure(s), but the commit moves ${n} (${countLine(moved, "its parent")})`,
      );
  return problems;
}

/** This file, whose first commit starts the rule. */
const SELF = "scripts/check-rerecord-count.ts";

/**
 * Every problem in the range's non-merge figure commits, by short sha.
 * Skipped: the commit that adds this file, its ancestors, and any commit
 * authored at or before it (a replay with `commit -C` keeps that date).
 * `note` gets a line for each commit that passes on a later commit's count.
 */
export function checkRange(
  git: Git,
  range: string,
  note: (line: string) => void = () => {},
): string[] {
  const head = range.split("..").pop() || "HEAD";
  const [start, startDate] = git(
    "log",
    "--diff-filter=A",
    "--format=%H %at",
    head,
    "--",
    SELF,
  )
    .split("\n")
    .filter(Boolean)
    .pop()
    ?.split(" ") ?? [undefined, undefined];
  const since = start ? [`^${start}`, "--"] : ["--"];
  const shas = git(
    "rev-list",
    "--no-merges",
    "--reverse",
    "--format=%H %at",
    "--no-commit-header",
    range,
    ...since,
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split(" "))
    .filter(([, date]) => !startDate || Number(date) > Number(startDate))
    .map(([sha]) => sha!);
  const commits = shas.map((sha) => ({
    sha,
    raw: git("log", "-1", "--format=%B", sha),
  }));
  const corrections = commits.flatMap(({ raw }) => correctedCounts(raw));
  return commits.flatMap(({ sha, raw }) => {
    if (rerecordItems(parseMessage(raw)).length === 0) return [];
    const moved = measure(git, `${sha}^`, sha);
    const corrected = corrections
      .filter((c) => c.sha === sha)
      .map((c) => c.count);
    const problems = countProblems(raw, moved, corrected);
    if (corrected.length > 0 && problems.length === 0)
      note(
        `${sha.slice(0, 12)}: moves ${moved.changes.length} figure(s), as a later Rerecord-count: says`,
      );
    return problems.map((p) => `${sha.slice(0, 12)}: ${p}`);
  });
}

function main(argv: string[]): number {
  const at = argv.indexOf("--range");
  const range = at === -1 ? undefined : argv[at + 1];
  if (!range) {
    console.error(
      'usage: check-rerecord-count.ts --range "$(git merge-base origin/main HEAD)..HEAD"',
    );
    return 2;
  }
  const git: Git = (...args) =>
    execFileSync("git", args, {
      encoding: "utf8",
      maxBuffer: 1 << 30,
      stdio: ["ignore", "pipe", "pipe"],
    });
  const problems = checkRange(git, range, (line) => console.log(line));
  for (const p of problems) console.error(p);
  if (problems.length > 0) {
    console.error(
      `\n${problems.length} re-record count problem(s); run scripts/baseline-diff.ts <sha>^ and quote its count line (docs/TESTING.md § Updating snapshots).`,
    );
    return 1;
  }
  console.log(
    `Re-record counts: every figure commit in ${range} states what it moved.`,
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  process.exitCode = main(process.argv.slice(2));
