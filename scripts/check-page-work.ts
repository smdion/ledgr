/**
 * Page work limit (CI blocks on it). The page timer (scripts/perf/page-calls.ts) loads every
 * manifest page once, cold then warm, on a SQLite test database seeded with the e2e-d household,
 * its clock stopped at the baseline suite's instant, then the Dashboard on a household with bank
 * feeds. scripts/ratchets/page-work.json records each page's SQL statements and engine runs per
 * pass, and the shell's: not its time, so slow code between statements passes. A page fails over
 * twice its recorded statements (a new query per row), or on one more engine run (a lost cache).
 * A new or removed page is recorded with `--update`, which also lowers the counts that fell and
 * never raises one; check-ratchets holds the file against the base.
 *
 *   pnpm check:page-work [--update]
 */
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { PAGE_WORK_FILE, type Counts } from "./ratchets/counts";

const HOUSEHOLD = "e2e-d";
/** scripts/perf/feed-households.ts */
const FEED_HOUSEHOLD = "feeds-120";
/** tests/baseline/router-suite.ts's BASELINE_NOW. */
const FIXED_NOW = "2026-03-07T18:00:00.000Z";

type CallSummary = { path: string; sqlStatements: number; engineRuns: number };
type PassSummary = {
  sqlStatements: number;
  engineRuns: number;
  calls: CallSummary[];
};
type Report = {
  report: Record<string, { cold: PassSummary; warm: PassSummary }>;
};

/** The timer's report as flat counts: `<page> <pass> sql|engine`, and the shell's once. */
export function countsOf({ report }: Report): Counts {
  const counts: Counts = {};
  const routes = Object.keys(report);
  for (const pass of ["cold", "warm"] as const) {
    const shell = (report[routes[0]!]?.[pass].calls ?? []).filter((c) =>
      c.path.startsWith("shell:"),
    );
    counts[`shell ${pass} sql`] = shell.reduce(
      (n, c) => n + c.sqlStatements,
      0,
    );
    counts[`shell ${pass} engine`] = shell.reduce(
      (n, c) => n + c.engineRuns,
      0,
    );
    for (const route of routes) {
      counts[`${route} ${pass} sql`] = report[route]![pass].sqlStatements;
      counts[`${route} ${pass} engine`] = report[route]![pass].engineRuns;
    }
  }
  return counts;
}

type Verdict = {
  ok: boolean;
  /** What `--update` writes, unless a count is over its limit. */
  update?: Counts;
  messages: string[];
};

/** A statement count's limit is twice the recorded one; an engine run's is the recorded one. */
const limitOf = (key: string, recorded: number) =>
  key.endsWith(" sql") ? recorded * 2 : recorded;

/** A count over its limit fails; a new page or a gone one fails until `--update` records it. */
export function judge(recorded: Counts, measured: Counts): Verdict {
  const over = Object.entries(measured).filter(([k, n]) => {
    const was = recorded[k];
    return was !== undefined && n > limitOf(k, was);
  });
  if (over.length > 0)
    return {
      ok: false,
      messages: [
        `Page work is over its limit:\n  ${over.map(([k, n]) => `${k}: ${n}, ${recorded[k]} recorded`).join("\n  ")}`,
        "Find the lost cache, the new query per row or the new engine run. A higher count needs the",
        `maintainer, and a "Ratchet-raise: ${PAGE_WORK_FILE} — <key> +N, <reason>" line.`,
      ],
    };
  const update = Object.fromEntries(
    Object.entries(measured).map(([k, n]) => [
      k,
      Math.min(n, recorded[k] ?? Infinity),
    ]),
  );
  const pages = [
    ...Object.keys(measured).filter((k) => !(k in recorded)),
    ...Object.keys(recorded).filter((k) => !(k in measured)),
  ];
  if (pages.length > 0)
    return {
      ok: false,
      update,
      messages: [
        `New or removed pages:\n  ${pages.join("\n  ")}`,
        `Run pnpm check:page-work --update and commit ${PAGE_WORK_FILE}.`,
      ],
    };
  return {
    ok: true,
    update,
    messages: [
      `Page work: ${Object.keys(measured).length} counts within their limits.`,
    ],
  };
}

/** Every page on the e2e-d household, then the Dashboard on one with 120 reports from each of ten
 *  bank feeds, its counts named `feeds-120 …`. */
function measure(): Counts {
  const withFeeds = timed(FEED_HOUSEHOLD, ["--pages", "/"]);
  return {
    ...timed(HOUSEHOLD),
    ...Object.fromEntries(
      Object.entries(withFeeds).map(([k, n]) => [`${FEED_HOUSEHOLD} ${k}`, n]),
    ),
  };
}

/** Seeds a new SQLite test database and runs the timer once per page. */
function timed(household: string, pages: string[] = []): Counts {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "page-work-"));
  try {
    const out = path.join(dir, "report.json");
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      SQLITE_PATH: path.join(dir, "ledgr_test_page_work.db"),
    };
    delete env.DATABASE_URL;
    const run = spawnSync(
      path.join("node_modules", ".bin", "tsx"),
      [
        "scripts/perf/page-calls.ts",
        "--seed",
        household,
        ...pages,
        "--reps",
        "1",
        "--now",
        FIXED_NOW,
        "--out",
        out,
      ],
      { env, stdio: ["ignore", "ignore", "inherit"] },
    );
    if (run.status !== 0)
      throw new Error(`check:page-work: the page timer exited ${run.status}`);
    return countsOf(JSON.parse(fs.readFileSync(out, "utf8")) as Report);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function main(argv: string[]): number {
  const recorded = fs.existsSync(PAGE_WORK_FILE)
    ? (JSON.parse(fs.readFileSync(PAGE_WORK_FILE, "utf8")) as Counts)
    : {};
  const verdict = judge(recorded, measure());
  if (argv.includes("--update") && verdict.update) {
    fs.writeFileSync(
      PAGE_WORK_FILE,
      `${JSON.stringify(verdict.update, null, 2)}\n`,
    );
    console.log(`${PAGE_WORK_FILE} updated.`);
    return 0;
  }
  for (const m of verdict.messages)
    (verdict.ok ? console.log : console.error)(m);
  return verdict.ok ? 0 : 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  process.exitCode = main(process.argv.slice(2));
