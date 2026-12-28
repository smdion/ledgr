/**
 * The counts that guard a rule, and the behaviour baseline, checked against
 * the merge base (CI blocks on it). Each count is compared with its copy at
 * `--base`, so a commit can't loosen the rule it is checked by:
 *
 *   eslint-suppressions.json, eslint-suppressions-typed.json,
 *   tests/accessibility/axe-baseline.json (counts per page and rule),
 *   scripts/calculation-register-baseline.json (lists and risk labels),
 *   the counts files in ratchets/counts.ts's COUNT_FILES (copied code,
 *   procedures without a doc comment, hand-written colours),
 *   the coverage thresholds and excludes in vitest.config.ts, the known lists
 *   in ratchets/code-limits.ts's LIST_FILES,
 *   and tests/baseline/__baseline__/**, __sync__/** and __text__/**.
 *
 * A move or split is a redistribution, not a rise: each added file is matched
 * to the file its lines came from, and the counts of the files so joined are
 * summed against their old entries. Counts are compared commit by commit,
 * each with its parent: a rise passes only when that commit carries a
 * `Ratchet-raise:` line naming the entry and at least its rise
 * (scripts/ratchets/raise.ts has the format), or the commit reverts the one
 * that lowered it. Every excused rise is printed. A baseline file that
 * changes needs a `Figure-change:` line in a commit that changes it; a new
 * file and a deleted one pass.
 *
 *   tsx scripts/check-ratchets.ts --base "$(git merge-base origin/main HEAD)" [--head <ref>]
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  COUNT_FILES,
  REGISTER_FILE,
  SUPPRESSION_FILES,
  countRises,
  registerRises,
  suppressionRises,
  type Counts,
  type Register,
} from "./ratchets/counts";
import {
  COVERAGE_FILE,
  LIST_FILES,
  coverageRises,
  listRises,
} from "./ratchets/code-limits";
import {
  commitsIn,
  gitIn,
  parseNumstat,
  trailerValues,
  type Git,
} from "./commit-log";
import { attributeMoves, groupsOf, parseDiff } from "./ratchets/moves";
import { RAISE, excuse, readRaise } from "./ratchets/raise";
import type { Rise, Tree } from "./ratchets/rise";
import { shownRev, textAtRev } from "./text-at-rev";

export const BASELINE_DIRS = [
  "tests/baseline/__baseline__",
  "tests/baseline/__sync__",
  "tests/baseline/__text__",
];

/** The lines that sign a changed baseline; commits before v0.12.1 used the second. */
const BASELINE_LINES = ["Figure-change", "Baseline-rerecord"];

export type Commit = { sha: string; message: string; files: string[] };

/** The changed baseline files no commit that changes them signs. */
export function unsignedBaselines(
  changed: string[],
  commits: Commit[],
): string[] {
  const signed = commits.filter((c) =>
    BASELINE_LINES.some((key) => trailerValues(c.message, key).length > 0),
  );
  return changed.filter((file) => !signed.some((c) => c.files.includes(file)));
}

const treeAt =
  (git: Git, ref: string): Tree =>
  (file) =>
    textAtRev(git, ref, file) ?? undefined;

/** Each non-merge commit in base..head with its message and changed files. */
function commitsWithFiles(git: Git, base: string, head: string): Commit[] {
  return commitsIn(`${base}..${head}`, git).map((sha) => ({
    sha,
    message: git("log", "-1", "--format=%B", sha),
    files: parseNumstat(
      git("show", "--numstat", "--no-renames", "--format=", sha),
    ).map((change) => change.file),
  }));
}

function renamesIn(git: Git, from: string, to: string): Map<string, string> {
  const renames = new Map<string, string>();
  for (const line of git("diff", "-M", "--name-status", from, to).split("\n")) {
    const [status = "", old, now] = line.split("\t");
    if (status.startsWith("R") && old && now) renames.set(now, old);
  }
  return renames;
}

export const RATCHET_FILES = [
  ...SUPPRESSION_FILES,
  REGISTER_FILE,
  ...Object.keys(COUNT_FILES),
  COVERAGE_FILE,
  ...LIST_FILES,
];

/** Every count that rose from `from` to `to`, moves and splits counted. */
export function risesBetween(git: Git, from: string, to: string): Rise[] {
  const was = treeAt(git, from);
  const now = treeAt(git, to);
  const diffs = parseDiff(git("diff", "--no-renames", "-U0", from, to));
  const moves = attributeMoves(diffs, renamesIn(git, from, to));
  const group = groupsOf(moves);
  const json = <T>(tree: Tree, file: string, empty: T): T => {
    const text = tree(file);
    return text === undefined ? empty : (JSON.parse(text) as T);
  };
  const both = (file: string) => [was(file) ?? "", now(file) ?? ""] as const;
  const emptyRegister: Register = {
    risk: {},
    highRiskWithoutIndependentTest: [],
    exportsWithoutRow: [],
  };
  return [
    ...SUPPRESSION_FILES.flatMap((file) =>
      suppressionRises(file, json(was, file, {}), json(now, file, {}), group),
    ),
    ...registerRises(
      json(was, REGISTER_FILE, emptyRegister),
      json(now, REGISTER_FILE, emptyRegister),
    ),
    ...Object.keys(COUNT_FILES).flatMap((file) =>
      countRises(
        file,
        json<Counts | undefined>(was, file, undefined),
        json<Counts | undefined>(now, file, undefined),
      ),
    ),
    ...coverageRises(...both(COVERAGE_FILE), moves),
    ...LIST_FILES.flatMap((file) => listRises(file, ...both(file), moves)),
  ];
}

/**
 * The rises a merge makes itself: an entry that rose against every parent.
 * What one parent brings in was checked in its own commits (or is the base's).
 */
function mergeRises(git: Git, sha: string): Rise[] {
  const parents = git("log", "-1", "--format=%P", sha).trim().split(" ");
  const sides = parents.map((p) => risesBetween(git, p, sha));
  const [first = [], ...rest] = sides;
  return first.flatMap((rise) => {
    const others = rest.map((side) => side.find((r) => r.id === rise.id));
    if (others.some((r) => r === undefined)) return [];
    const by = [rise, ...others].map((r) => r!.by);
    return [
      {
        ...rise,
        by: by.every((n) => n !== undefined) ? Math.min(...by) : undefined,
      },
    ];
  });
}

const short = (sha: string) => sha.slice(0, 8);
const plus = (rise: Rise) => (rise.by === undefined ? "" : ` (+${rise.by})`);

/** `This reverts commit <sha>` in a message → that sha. */
const reverted = (message: string) =>
  /^This reverts commit ([0-9a-f]{7,40})\b/m.exec(message)?.[1];

export type RatchetReport = { failures: string[]; excused: string[] };

export function checkRatchets(
  base: string,
  head: string,
  cwd = process.cwd(),
): RatchetReport {
  const git = gitIn(cwd);
  const commits = commitsWithFiles(git, base, head);
  const merges = git("rev-list", "--merges", "--reverse", `${base}..${head}`)
    .split("\n")
    .filter(Boolean);
  const failures: string[] = [];
  const excused: string[] = [];

  const judge = (sha: string, message: string, rises: Rise[]) => {
    const undone = reverted(message);
    // A revert may put an entry back to its value before the reverted commit.
    let stillHigher: Set<string> | undefined;
    try {
      if (undone)
        stillHigher = new Set(
          risesBetween(git, `${undone}^`, sha).map((r) => r.id),
        );
    } catch {
      stillHigher = undefined; // the reverted commit isn't in this clone
    }
    for (const rise of rises) {
      const where = `${short(sha)} ${rise.file}: ${rise.text}${plus(rise)}`;
      if (stillHigher && !stillHigher.has(rise.id)) {
        excused.push(
          `${where}, by the revert of ${short(undone!)}: back to its value before it`,
        );
        continue;
      }
      const verdict = excuse(rise, message);
      if (verdict.ok) excused.push(`${where}, by "${verdict.trailer}"`);
      else
        failures.push(
          `${where}: ${verdict.why} — bring the count back down; raising it needs the maintainer, and "${RAISE}: ${rise.file} — <entry> +<N>, <reason>" in that commit`,
        );
    }
  };

  for (const c of commits) {
    for (const value of trailerValues(c.message, RAISE))
      if (!readRaise(value))
        failures.push(
          `${short(c.sha)}: "${RAISE}: ${value}": write ${RAISE}: <file> — <entry> +<N>, <reason>`,
        );
    if (c.files.some((f) => RATCHET_FILES.includes(f)))
      judge(c.sha, c.message, risesBetween(git, `${c.sha}^`, c.sha));
  }
  for (const sha of merges)
    judge(sha, git("log", "-1", "--format=%B", sha), mergeRises(git, sha));

  const changed = git(
    "diff",
    "--no-renames",
    "--diff-filter=MT",
    "--name-only",
    base,
    head,
    "--",
    ...BASELINE_DIRS,
  )
    .split("\n")
    .filter(Boolean);
  for (const file of unsignedBaselines(changed, commits))
    failures.push(
      `${file}: the behaviour baseline changed, and no commit that changes it has a "Figure-change: <household>: $A → $B, <cause>" line`,
    );
  return { failures, excused };
}

function main(argv: string[]): number {
  const value = (flag: string) => {
    const i = argv.indexOf(flag);
    return i === -1 ? undefined : argv[i + 1];
  };
  const base = value("--base");
  const head = value("--head") ?? "HEAD";
  if (!base) {
    console.error(
      'usage: check-ratchets.ts --base "$(git merge-base origin/main HEAD)" [--head <ref>]',
    );
    return 2;
  }
  if (process.env.LEDGR_BASELINE_WRITE) {
    console.error(
      "LEDGR_BASELINE_WRITE is set: the baseline tests would rewrite what they check.",
    );
    return 1;
  }
  const { failures, excused } = checkRatchets(base, head);
  for (const line of excused) console.log(`excused: ${line}`);
  for (const line of failures) console.error(line);
  const since = shownRev(base);
  if (failures.length > 0) {
    console.error(
      `\n${failures.length} failure(s) since ${since}, ${excused.length} rise(s) excused; see docs/RULES.md § Tests and changes.`,
    );
    return 1;
  }
  console.log(
    excused.length > 0
      ? `Counts: ${excused.length} rise(s) since ${since}, each excused in its own commit (listed above); nothing else rose, and every changed baseline is signed.`
      : `Counts: nothing rose since ${since}, and every changed baseline is signed.`,
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  process.exitCode = main(process.argv.slice(2));
