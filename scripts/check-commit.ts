/**
 * The commit lines (CONTRIBUTING § Commits). With `--strict`, which the commit-msg hook and CI
 * pass, a missing or malformed line blocks. The size, type prefix and body checks only warn.
 *
 *   tsx scripts/check-commit.ts --message-file .git/COMMIT_EDITMSG  (the hook: the staged change;
 *                                                                    under `git commit --amend`, or with --amend,
 *                                                                    against HEAD's parent: the amended commit's diff)
 *   tsx scripts/check-commit.ts --range origin/main..HEAD           (CI: every commit since the merge base)
 *
 * Blocks:
 * - `Figure-change: <household>: $A → $B, <cause>` on a commit that changes or removes lines of a
 *   recorded figure. `Figure-change: none, <reason>` says no figure moved.
 * - A hand-worked case that stops being an expected failure is named in a `Figure-change:` line.
 * - A `refactor:` commit moves no figure.
 * - `API: <procedure or field>: <change>` and the subject's `!` come together.
 * - `Visible: <what the user sees>`, or `Visible: none`, on a commit that changes a screen (the
 *   hook only; over a range it warns).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  commitsIn,
  gitIn,
  parseMessage,
  parseNumstat,
  trailerValues,
  type FileChange,
  type ParsedMessage,
} from "./commit-log";

const FIGURE_CHANGE = "Figure-change";

const TYPE_PREFIX =
  /^(feat|fix|refactor|perf|test|docs|build|ci|chore|style|revert|release)(\([^)]+\))?!?: \S/;
const MAX_SRC_LINES = 600;
const MAX_ENGINE_FILES = 12;

/** Generated from other files, so not counted in a commit's size. */
const GENERATED = [
  /^src\/lib\/db\/sqlite\//,
  /^src\/lib\/db\/schema-sqlite\.ts$/,
  /^src\/server\/tools\/generated\/chat-docs\.json$/,
  /^src\/lib\/generated\//,
];
const ENGINE_OR_TAX = [
  /^src\/lib\/pure\/(engine|tax|paycheck)\//,
  /^src\/lib\/pure\/contributions\/irs-limits\.ts$/,
  /^src\/lib\/tax-data\//,
  /^src\/lib\/config\/[^/]*tax[^/]*\.ts$/,
];
const SCREEN = /^src\/(app|components)\/.*\.tsx$/;

/**
 * Recorded figures: the behavior, sync, text and screens baselines, the
 * engine and Simulation snapshots, the answer key, and the expected-rows
 * fixtures (`tests/fixtures/*-rows.json`).
 */
const RECORDED_FIGURES = [
  /^tests\/baseline\/__(baseline|sync|text|screens)__\//,
  /^tests\/pure\/(engine|simulation)\/__snapshots__\//,
  /^tests\/(.+\/)?answer-key[^/]*\.test\.tsx?$/,
  /^tests\/fixtures\/answer-key[^/]*\.ts$/,
  /^tests\/fixtures\/[^/]+-rows\.json$/,
];

export type CommitFacts = {
  message: ParsedMessage;
  files: FileChange[];
  /** Answer-key expected failures the commit flips or deletes. */
  droppedXfails?: string[];
};

export type Finding = { rule: string; text: string; blocks: boolean };

const block = (rule: string, text: string): Finding => ({
  rule,
  text,
  blocks: true,
});
const warn = (rule: string, text: string): Finding => ({
  rule,
  text,
  blocks: false,
});

// ---------------------------------------------------------------------------
// The lines that block
// ---------------------------------------------------------------------------

/**
 * Recorded-figure files whose lines change or go: a new file or case only
 * adds lines, so it moves no figure.
 */
export function changedFigureFiles(files: FileChange[]): string[] {
  return files
    .filter(
      (c) => c.deleted > 0 && RECORDED_FIGURES.some((p) => p.test(c.file)),
    )
    .map((c) => c.file);
}

/** `<household or case>: … A → B …, <cause>` */
const FIGURE_LINE = /^.+?: .*\S ?→ ?\S.*, \S/;
/** `none, <reason>`, or `none recorded; <what moves on screen>`. */
const NO_FIGURE = /^none\b[^,;]*[,;] \S/;
/** How commits before this rule said that a re-recorded file moved no figure. */
const OLD_NO_FIGURE = /^\S.*?\s+(?:—|--)\s+none\b/;

const FIGURE_FORM = `"${FIGURE_CHANGE}: <household>: $A → $B, <cause>" (or "${FIGURE_CHANGE}: none, <reason>" when no figure moves)`;

function figureFindings({ message, files, droppedXfails }: CommitFacts) {
  const lines = trailerValues(message.raw, FIGURE_CHANGE);
  const touched = changedFigureFiles(files);
  // Where no recorded figure changes, a line in its own words only warns.
  const form = touched.length > 0 ? block : warn;
  const findings: Finding[] = lines
    .filter((line) => !FIGURE_LINE.test(line) && !NO_FIGURE.test(line))
    .map((line) =>
      form("figure-form", `"${FIGURE_CHANGE}: ${line}": write ${FIGURE_FORM}`),
    );
  const saidNone = trailerValues(message.raw, "Baseline-rerecord").some((v) =>
    OLD_NO_FIGURE.test(v),
  );
  if (touched.length > 0 && lines.length === 0 && !saidNone)
    findings.push(
      block(
        "figure-change",
        `changes recorded figures (${touched.slice(0, 3).join(", ")}${touched.length > 3 ? ", …" : ""}): add ${FIGURE_FORM}`,
      ),
    );
  // A case id may hold a colon (limits/IRA-2JOB:save), so only the colon
  // that ends the name is dropped ("tax/E6: …").
  const named = new Set(
    lines.flatMap((line) =>
      line.split(/[\s,;()]+/).map((token) => token.replace(/:+$/, "")),
    ),
  );
  for (const id of droppedXfails ?? [])
    if (!named.has(id))
      findings.push(
        block(
          "xfail-flip",
          `${id} is no longer an expected failure: name it in a "${FIGURE_CHANGE}: ${id}: $A → $B, <cause>" line`,
        ),
      );
  const moved = lines.some((line) => !NO_FIGURE.test(line));
  if (moved && /^refactor\b/.test(message.subject))
    findings.push(
      block(
        "refactor-figure",
        `refactor: moves no figure, but a ${FIGURE_CHANGE}: line names one: type it fix: or feat:`,
      ),
    );
  return findings;
}

/** A `revert:` subject, or git's default `Revert "…"` one. */
const isRevert = (subject: string) =>
  /^revert(\([^)]+\))?!?: /.test(subject) || subject.startsWith('Revert "');

function apiFindings({ message }: CommitFacts): Finding[] {
  const breaking = /^[a-z]+(\([^)]+\))?!:/.test(message.subject);
  const lines = trailerValues(message.raw, "API");
  if (lines.length > 0 && !breaking)
    return [
      block(
        "api",
        "an API: line marks a breaking API change: type it feat!: or fix!:",
      ),
    ];
  if (breaking && lines.length === 0 && !isRevert(message.subject))
    return [
      block(
        "api",
        'a breaking change (the "!") says what breaks in an "API: <procedure or field>: <change>" line',
      ),
    ];
  return [];
}

function visibleFindings({ message, files }: CommitFacts): Finding[] {
  if (trailerValues(message.raw, "Visible").length > 0) return [];
  const screen = files.find((c) => SCREEN.test(c.file));
  return screen
    ? [
        block(
          "visible",
          `changes a screen (${screen.file}): add "Visible: <what the user sees>", or "Visible: none"`,
        ),
      ]
    : [];
}

// ---------------------------------------------------------------------------
// The checks that warn
// ---------------------------------------------------------------------------

const isCounted = (file: string) =>
  file.startsWith("src/") && !GENERATED.some((pattern) => pattern.test(file));

function shapeFindings({ message, files }: CommitFacts): Finding[] {
  const findings: Finding[] = [];
  if (!TYPE_PREFIX.test(message.subject) && !isRevert(message.subject))
    findings.push(
      warn(
        "prefix",
        `subject has no type prefix (fix:, feat:, refactor:, docs:, test:, …): "${message.subject}"`,
      ),
    );
  if (message.body === "")
    findings.push(warn("why", "no body: say why the change is made"));
  const counted = files.filter((c) => isCounted(c.file));
  const lines = counted.reduce((sum, c) => sum + c.added + c.deleted, 0);
  if (lines > MAX_SRC_LINES)
    findings.push(
      warn(
        "size",
        `${lines} changed src/ lines (over ${MAX_SRC_LINES}): is it one behaviour?`,
      ),
    );
  const code = counted.filter((c) => !c.file.endsWith(".md"));
  if (
    code.length > MAX_ENGINE_FILES &&
    code.some((c) => ENGINE_OR_TAX.some((pattern) => pattern.test(c.file)))
  )
    findings.push(
      warn(
        "engine-files",
        `engine or tax commit touches ${code.length} src/ files (over ${MAX_ENGINE_FILES}): is it one behaviour?`,
      ),
    );
  return findings;
}

export function checkCommit(facts: CommitFacts): Finding[] {
  return [
    ...figureFindings(facts),
    ...apiFindings(facts),
    ...visibleFindings(facts),
    ...shapeFindings(facts),
  ];
}

// ---------------------------------------------------------------------------
// Expected failures in the answer key
// ---------------------------------------------------------------------------

/** An answer-key case id, as tests/fixtures/answer-key.ts checks it. */
const CASE_ID = /^[a-z]+\/[A-Za-z0-9][^\s]*$/;
const XFAIL_CALL = /\bxfail\(\{[^]{0,300}?\bid:\s*(["'`])(.*?)\1/g;
const FAILS_CALL = /\b(?:it|test)\.fails\(\s*(["'`])(.*?)\1/g;

/** The answer-key expected failures in a test file's text, by case id. */
export function expectedFailures(text: string): string[] {
  return [...text.matchAll(XFAIL_CALL), ...text.matchAll(FAILS_CALL)]
    .map((m) => (m[2] ?? "").split(" ")[0] ?? "")
    .filter((id) => CASE_ID.test(id));
}

/** One side of a full-context diff, its files joined. */
function sideOf(diff: string, side: "-" | "+"): string {
  const out: string[] = [];
  let inHunk = false;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) inHunk = false;
    else if (line.startsWith("@@ ")) inHunk = true;
    else if (inHunk && (line[0] === side || line[0] === " "))
      out.push(line.slice(1));
  }
  return out.join("\n");
}

/**
 * The expected failures a full-context diff of test files flips or deletes:
 * ids on the old side that no file's new side still expects to fail.
 */
export function droppedXfails(diff: string): string[] {
  const now = new Set(expectedFailures(sideOf(diff, "+")));
  const was = new Set(expectedFailures(sideOf(diff, "-")));
  return [...was].filter((id) => !now.has(id));
}

// ---------------------------------------------------------------------------
// git
// ---------------------------------------------------------------------------

const git = gitIn();

type Process = { parent: number; args: string[] };

/** A process's parent and arguments: /proc on Linux, else `ps` (whose arguments split on spaces). */
function readProcess(pid: number): Process | undefined {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const args = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0");
    // stat: "<pid> (<name>) <state> <ppid> …"; the name can hold spaces.
    const parent = stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1];
    return { parent: Number(parent), args: args.filter(Boolean) };
  } catch {
    try {
      const line = execFileSync("ps", ["-o", "ppid=,args=", "-p", `${pid}`], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      const [parent = "", ...args] = line.trim().split(/\s+/);
      return { parent: Number(parent), args };
    } catch {
      return undefined;
    }
  }
}

/** The arguments of the nearest `git` process above `pid` (the one running this hook), if any. */
export function gitAbove(
  pid: number,
  read: (pid: number) => Process | undefined = readProcess,
): string[] | undefined {
  for (let current = pid, depth = 0; current > 1 && depth < 20; depth++) {
    const entry = read(current);
    if (entry === undefined) return undefined;
    if (/^git(\.exe)?$/.test(path.basename(entry.args[0] ?? "")))
      return entry.args;
    current = entry.parent;
  }
  return undefined;
}

/** Whether git arguments amend HEAD: the last `--amend` (or a prefix git accepts, `--am`) or `--no-amend` wins. */
export function amends(args: string[]): boolean {
  let amend = false;
  for (const arg of args) {
    if (arg === "--") break;
    if (/^--am(e(nd?)?)?$/.test(arg)) amend = true;
    if (/^--no-am(e(nd?)?)?$/.test(arg)) amend = false;
  }
  return amend;
}

/** What the staged change is measured against: HEAD, or for an amend HEAD's parent (the empty tree for a first commit). */
function stagedBase(amending: boolean): string {
  if (!amending) return "HEAD";
  const [, parent] = git("rev-list", "--parents", "-n1", "HEAD")
    .trim()
    .split(" ");
  return parent ?? git("hash-object", "-t", "tree", "--stdin").trim();
}

/** A commit's facts from its message and `diff`, git's diff command over it. */
function factsOf(
  raw: string,
  diff: (...args: string[]) => string,
): CommitFacts {
  const files = parseNumstat(diff("--no-renames", "--numstat"));
  // Test code that loses lines: where an expected failure can flip.
  const tests = files
    .filter(
      (c) => c.deleted > 0 && /^tests\/.*\.(ts|tsx|js|mjs|cjs)$/.test(c.file),
    )
    .map((c) => c.file);
  return {
    message: parseMessage(raw),
    files,
    droppedXfails:
      tests.length > 0
        ? droppedXfails(diff("--no-renames", "-U1000000", "--", ...tests))
        : [],
  };
}

function report(label: string, findings: Finding[]) {
  for (const { blocks, text } of findings)
    console.warn(`${blocks ? "error" : "warning"}: ${label}: ${text}`);
}

function checkMessageFile(file: string, amending: boolean): Finding[] {
  const raw = readFileSync(file, "utf8");
  if (raw.startsWith("Merge ")) return [];
  const base = stagedBase(amending);
  const findings = checkCommit(
    factsOf(raw, (...args) => git("diff", "--cached", base, ...args)),
  );
  report("commit", findings);
  return findings;
}

function checkRange(range: string): Finding[] {
  return commitsIn(range, git).flatMap((sha) => {
    const facts = factsOf(git("log", "-1", "--format=%B", sha), (...args) =>
      git("show", "--format=", sha, ...args),
    );
    // Commits made before the Visible: line was checked lack it, so only the hook blocks on it.
    const findings = checkCommit(facts).map((f) =>
      f.rule === "visible" ? { ...f, blocks: false } : f,
    );
    report(`${sha.slice(0, 8)} ${facts.message.subject}`, findings);
    return findings;
  });
}

function main(args: string[]): number {
  const value = (flag: string) => {
    const index = args.indexOf(flag);
    return index === -1 ? undefined : args[index + 1];
  };
  const messageFile = value("--message-file");
  const range = value("--range");
  if (!messageFile && !range) {
    console.error(
      "usage: check-commit.ts --message-file <file> [--amend] | --range <a..b> [--strict]",
    );
    return 2;
  }
  const findings = messageFile
    ? checkMessageFile(
        messageFile,
        args.includes("--amend") || amends(gitAbove(process.ppid) ?? []),
      )
    : checkRange(range!);
  const errors = findings.filter((f) => f.blocks).length;
  if (findings.length > 0)
    console.warn(
      `${errors} missing or malformed commit line(s), ${findings.length - errors} warning(s); see CONTRIBUTING.md § Commits.`,
    );
  return args.includes("--strict") && errors > 0 ? 1 : 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  process.exitCode = main(process.argv.slice(2));
