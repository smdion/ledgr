/**
 * The engine's CPU time over tests/benchmarks/engine-cpu.test.ts's three households, 200 seeded
 * trials each on one thread, timed in CPU ms.
 *
 *   pnpm check:engine-cpu --release [vX.Y.Z] [--base-dir <checkout>]
 *       The check before a release (scripts/check-release.sh), on TIMING_HOST only. The last
 *       release (default: the newest tag HEAD or origin/main holds) and this tree run in turn,
 *       ROUNDS runs each, one at a time. Fails when a household's median ms per trial is over the
 *       release's by more than RELEASE_LIMIT, or when the release can't be built or timed.
 *   pnpm check:engine-cpu [--base <rev> | --base-dir <checkout>]
 *       By hand, to find what slowed it. The base (default: the merge base on origin/main) and
 *       HEAD run at once, ROUNDS rounds, launch order alternating. Fails when the rounds' median
 *       slowdown is over PAIRED_LIMIT. With --base, skips when no engine or Simulation file
 *       changed.
 *
 * The base (or the release) runs in a temporary worktree (or the --base-dir checkout, for a
 * runner copy with no git) with HEAD's copy of the measure, so both sides time the same steps. Its node_modules is HEAD's when the lockfiles
 * match, else its own install.
 */
import { execFileSync, spawn } from "node:child_process";
import * as fs from "node:fs";
import { hostname, tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { median } from "./median";
import { shownRev } from "../text-at-rev";

const PAIRED_LIMIT = 0.1;
const RELEASE_LIMIT = 0.15;
const ROUNDS = 5;
/** The reserved runner the release check is timed on. */
const TIMING_HOST = "ledgr-test4";
const MEASURE = "tests/benchmarks/engine-cpu.test.ts";
/** A change under these paths can change the engine's work. */
const ENGINE_PATHS = [
  "src/lib/pure/engine",
  "src/lib/pure/simulation",
  "src/server/services/simulation",
];

/** Each household's CPU ms for one run of the measure. */
export type Measured = Record<string, { cpuMs: number; trials: number }>;
type Side = "base" | "head";
type Verdict = { ok: boolean; lines: string[] };

const total = (m: Measured) =>
  Object.values(m).reduce((sum, h) => sum + h.cpuMs, 0);

/** Over the limit by more than float error: +10% exactly passes. */
const over = (change: number, limit: number) =>
  Math.round(change * 1e6) > Math.round(limit * 1e6);

const percent = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;

/**
 * Each round's slowdown is HEAD's total over the base's, both run at once; the verdict reads the
 * median.
 */
export function pairedVerdict(
  rounds: { base: Measured; head: Measured }[],
): Verdict {
  const slowdowns = rounds.map((r) => total(r.head) / total(r.base) - 1);
  const middle = median(slowdowns);
  const lines = rounds.map(
    (r, i) =>
      `round ${i + 1}: base ${Math.round(total(r.base))} ms, HEAD ${Math.round(total(r.head))} ms, ${percent(slowdowns[i]!)}`,
  );
  const ok = !over(middle, PAIRED_LIMIT);
  lines.push(
    `Engine CPU, paired median ${percent(middle)} (fails over ${percent(PAIRED_LIMIT)}): ${ok ? "ok" : "FAILED"}.`,
  );
  return { ok, lines };
}

/** Each household's median ms per trial over the runs. */
export function msPerTrial(runs: Measured[]): Record<string, number> {
  const keys = Object.keys(runs[0] ?? {});
  return Object.fromEntries(
    keys.map((k) => [
      k,
      Number(median(runs.map((r) => r[k]!.cpuMs / r[k]!.trials)).toFixed(2)),
    ]),
  );
}

/** The newest vX.Y.Z among the tags. */
export function newestRelease(tags: string[]): string | undefined {
  return tags
    .filter((t) => /^v\d+\.\d+\.\d+$/.test(t))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))[0];
}

/** One run at a time, the two sides in turn, so a slow spell on the host reaches both. */
export function releaseOrder(rounds: number): Side[] {
  return Array.from({ length: rounds }, (): Side[] => ["base", "head"]).flat();
}

/** The release check runs on one host, so one release's verdict reads like the next's. */
export function offTimingHost(host: string): Verdict | null {
  if (host === TIMING_HOST) return null;
  return {
    ok: false,
    lines: [
      `Engine CPU, release: not run: this is ${host}, the timing host is ${TIMING_HOST}.`,
    ],
  };
}

/** Each household's median ms per trial in this tree against the last release's. */
export function releaseVerdict(
  tag: string,
  last: Measured[],
  head: Measured[],
): Verdict {
  const was = msPerTrial(last);
  const now = msPerTrial(head);
  const households = [...new Set([...Object.keys(was), ...Object.keys(now)])];
  let ok = households.length > 0;
  const lines = households.map((key) => {
    const before = was[key];
    const after = now[key];
    if (before === undefined || after === undefined) {
      ok = false;
      return `${key}: not measured ${before === undefined ? `at ${tag}` : "in this tree"}: FAILED`;
    }
    const change = after / before - 1;
    const failed = over(change, RELEASE_LIMIT);
    if (failed) ok = false;
    return `${key}: ${after} ms per trial, ${before} at ${tag}, ${percent(change)}${failed ? ": FAILED" : ""}`;
  });
  lines.push(
    `Engine CPU, release (fails over ${percent(RELEASE_LIMIT)} per household): ${ok ? "ok" : "FAILED"}.`,
  );
  return { ok, lines };
}

const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8" }).trim();

/** Runs the measure in `root`; resolves to the households it measured. */
function measure(root: string, label: string): Promise<Measured> {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "engine-cpu-"));
  const out = path.join(dir, "out.jsonl");
  const vitest = path.resolve(root, "node_modules/.bin/vitest");
  const args = ["run", "--project=benchmarks", MEASURE];
  const start = performance.now();
  return new Promise((resolve, reject) => {
    const child = spawn(vitest, args, {
      cwd: root,
      stdio: ["ignore", "ignore", "inherit"],
      env: {
        ...process.env,
        ENGINE_CPU_OUT: out,
        ENGINE_CPU_LABEL: label,
        ENGINE_CPU_REPS: process.env.ENGINE_CPU_REPS ?? "2",
      },
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0)
        return reject(new Error(`engine-cpu: ${label} exited ${code}`));
      const seconds = Math.round((performance.now() - start) / 1000);
      console.log(`engine-cpu: ${label} measured in ${seconds} s`);
      const line = fs.readFileSync(out, "utf8").trim().split("\n").pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
      resolve((JSON.parse(line) as { measured: Measured }).measured);
    });
  });
}

/** Gives a base checkout HEAD's copy of the measure and a node_modules. */
function prepareBase(root: string) {
  fs.mkdirSync(path.dirname(path.join(root, MEASURE)), { recursive: true });
  fs.copyFileSync(MEASURE, path.join(root, MEASURE));
  if (fs.existsSync(path.join(root, "node_modules"))) return;
  const lock = (dir: string) =>
    fs.readFileSync(path.join(dir, "pnpm-lock.yaml"), "utf8");
  if (lock(root) === lock("."))
    fs.symlinkSync(
      path.resolve("node_modules"),
      path.join(root, "node_modules"),
    );
  else
    execFileSync("pnpm", ["install", "--frozen-lockfile"], {
      cwd: root,
      stdio: "inherit",
    });
}

/** The base checked out beside HEAD in a temporary worktree. */
function baseTree(rev: string): { root: string; remove: () => void } {
  const root = fs.mkdtempSync(path.join(tmpdir(), "engine-cpu-base-"));
  git("worktree", "add", "--detach", root, rev);
  const remove = () => git("worktree", "remove", "--force", root);
  try {
    prepareBase(root);
  } catch (error) {
    remove();
    throw error;
  }
  return { root, remove };
}

async function pairedRounds(baseRoot: string): Promise<Verdict> {
  const rounds: { base: Measured; head: Measured }[] = [];
  for (let i = 0; i < ROUNDS; i++) {
    const baseFirst = i % 2 === 0;
    const [firstRoot, secondRoot] = baseFirst
      ? [baseRoot, "."]
      : [".", baseRoot];
    const first = measure(firstRoot, baseFirst ? "base" : "head");
    first.catch(() => undefined); // Promise.all below reports it
    await new Promise((r) => setTimeout(r, 3000));
    const second = measure(secondRoot, baseFirst ? "head" : "base");
    const [a, b] = await Promise.all([first, second]);
    rounds.push(baseFirst ? { base: a, head: b } : { base: b, head: a });
    console.log(`engine-cpu: round ${i + 1} of ${ROUNDS} done`);
  }
  return pairedVerdict(rounds);
}

/** `--base-dir` names a base checkout already on disk (a runner copy has no git). */
async function paired(base: string | undefined, baseDir?: string) {
  if (baseDir) {
    prepareBase(baseDir);
    return pairedRounds(baseDir);
  }
  base ??= git("merge-base", "origin/main", "HEAD");
  if (!git("diff", "--name-only", base, "HEAD", "--", ...ENGINE_PATHS))
    return {
      ok: true,
      lines: [
        `Engine CPU, paired: no engine or Simulation file changed since ${shownRev(base)}.`,
      ],
    };
  const tree = baseTree(base);
  try {
    return await pairedRounds(tree.root);
  } finally {
    tree.remove();
  }
}

/** A release is tagged on main's merge commit, which a version branch may not hold. */
function lastRelease(): string {
  let tags: string;
  try {
    tags = git("tag", "--list", "--merged", "HEAD", "--merged", "origin/main");
  } catch (error) {
    throw new Error(
      `engine-cpu: can't read the release tags. Without git, name a checkout of the last release with --base-dir.\n${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const tag = newestRelease(tags.split("\n"));
  if (!tag)
    throw new Error("engine-cpu: no release tag to compare with; fetch tags.");
  return tag;
}

async function releaseRuns(baseRoot: string, tag: string): Promise<Verdict> {
  const runs: Record<Side, Measured[]> = { base: [], head: [] };
  for (const side of releaseOrder(ROUNDS)) {
    const [root, name] = side === "base" ? [baseRoot, tag] : [".", "this tree"];
    runs[side].push(
      await measure(root, `${name}, run ${runs[side].length + 1}`),
    );
  }
  return releaseVerdict(tag, runs.base, runs.head);
}

/** `--base-dir` holds the release to compare with; its package.json says which one. */
async function release(named?: string, baseDir?: string): Promise<Verdict> {
  const refused = offTimingHost(hostname());
  if (refused) return refused;
  if (baseDir) {
    const manifest = fs.readFileSync(
      path.join(baseDir, "package.json"),
      "utf8",
    );
    const held = `v${(JSON.parse(manifest) as { version: string }).version}`;
    if (named && named !== held)
      throw new Error(`engine-cpu: ${baseDir} holds ${held}, not ${named}.`);
    prepareBase(baseDir);
    return releaseRuns(baseDir, held);
  }
  const tag = named ?? lastRelease();
  const tree = baseTree(tag);
  try {
    return await releaseRuns(tree.root, tag);
  } finally {
    tree.remove();
  }
}

async function main(argv: string[]): Promise<number> {
  const option = (name: string) => {
    const at = argv.indexOf(name);
    return at >= 0 ? argv[at + 1] : undefined;
  };
  const named = option("--release");
  const verdict = argv.includes("--release")
    ? await release(
        named?.startsWith("--") ? undefined : named,
        option("--base-dir"),
      )
    : await paired(option("--base"), option("--base-dir"));
  for (const line of verdict.lines)
    (verdict.ok ? console.log : console.error)(line);
  return verdict.ok ? 0 : 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    },
  );
