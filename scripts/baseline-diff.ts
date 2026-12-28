/**
 * What a rewrite of the recorded baselines moved, one line per figure:
 * `household H, P, F: $A → $B`. Reads every changed file in the four
 * recorded folders (tests/baseline/__baseline__, __sync__, __text__ and
 * __screens__) between a git revision and the working tree (staged or not),
 * so a commit that rewrites them on purpose can show what it changed.
 *
 * A `.json` file is compared leaf by leaf. A number, flag or code
 * (`"on_track"`) that changes moves a figure; prose moves one for each
 * amount or rate in it that changes, so a reworded note moves none. A
 * field that appears or goes moves no figure: the summary counts those
 * fields apart, with "(none)" on the missing side. The named figures
 * (__baseline__) are stricter: P is the page and F the figure's name, and a
 * year, person or account that appears in a figure or leaves it moves it.
 * Only a name added to the list, or taken off it, moves none.
 *
 * A recorded screen (`.txt`) is page text, compared line by line: its
 * figures are its amounts and rates ($1,234.56, ($40), −15%). A wording
 * change moves none. An amount that changes moves one; where a changed run
 * keeps its lines, each line is compared with its counterpart figure by
 * figure, so two that trade places move two. In a run that gains or loses
 * lines, an amount that appears or goes moves one, unless the other side's
 * page shows that value elsewhere.
 * A file added or removed whole moves no figure; the summary counts those
 * files apart, and a renamed file counts as one of each.
 *
 * Usage: tsx scripts/baseline-diff.ts [<rev>] [--limit N], in either order
 *   <rev> defaults to HEAD; --limit caps the lines printed (default 200).
 */
import { execFileSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import type { Git } from "./commit-log";
import { BASELINE_DIRS as RATCHET_GUARDED_DIRS } from "./check-ratchets";
import { textAtRev } from "./text-at-rev";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RECORDED = "tests/baseline";
/** Files of named figures: page, figure, then its years, people or accounts. */
const NAMED_FIGURES =
  /^tests\/baseline\/(__baseline__|__sync__\/conversion)\/[^/]+\.json$/;
/** check-ratchets guards three folders; the screens are measured too. */
const BASELINE_DIRS = [...RATCHET_GUARDED_DIRS, `${RECORDED}/__screens__`];

export interface FigureChange {
  /** For a file that isn't a household's figures, its recorded folder
   *  (`__sync__/finalize`, `__screens__/ws-h2`, `__text__`). */
  household: string;
  /** The page, or the file's name. */
  source: string;
  field: string;
  before: unknown;
  after: unknown;
  /** A field that appears or goes: the shape changes, no figure moves. */
  shape?: true;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

/** Each leaf that differs between two parsed JSON values, by path. */
export function changedLeaves(
  before: unknown,
  after: unknown,
  at = "",
  separator = ".",
): { field: string; before: unknown; after: unknown }[] {
  if (isObject(before) && isObject(after)) {
    const list = Array.isArray(before) && Array.isArray(after);
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    keys.sort((a, b) => (list ? Number(a) - Number(b) : a.localeCompare(b)));
    return keys.flatMap((k) =>
      changedLeaves(
        before[k],
        after[k],
        list ? `${at}[${k}]` : at ? `${at}${separator}${k}` : k,
        separator,
      ),
    );
  }
  return Object.is(before, after) ? [] : [{ field: at, before, after }];
}

/** An amount as a page shows it, with its sign and suffix: $1,234.56, −$40, $519k. */
const AMOUNT = String.raw`[−+-]?\$\d+(?:,\d{3})*(?:\.\d+)?[kMB]?`;
/** A figure: an amount, an amount in parentheses ($1.00 owed), or a rate (−15%). */
const SCREEN_FIGURE = new RegExp(
  String.raw`\(${AMOUNT}\)|${AMOUNT}|[−+-]?\d+(?:,\d{3})*(?:\.\d+)?%`,
  "g",
);

/** The figures on some page text, in reading order. */
const figuresIn = (lines: string[]) =>
  lines.flatMap((line) => line.match(SCREEN_FIGURE) ?? []);

/** The runs of lines where two texts differ: what each run drops and adds. */
function changedRuns(was: string[], now: string[]) {
  const n = now.length;
  // common[i][j]: the longest common run of lines of was[i..] and now[j..].
  const common = Array.from(
    { length: was.length + 1 },
    () => new Uint32Array(n + 1),
  );
  for (let i = was.length - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      common[i]![j] =
        was[i] === now[j]
          ? common[i + 1]![j + 1]! + 1
          : Math.max(common[i + 1]![j]!, common[i]![j + 1]!);
  const runs: { dropped: string[]; added: string[] }[] = [];
  let run = { dropped: [] as string[], added: [] as string[] };
  let [i, j] = [0, 0];
  while (i < was.length || j < n) {
    if (i < was.length && j < n && was[i] === now[j]) {
      runs.push(run);
      run = { dropped: [], added: [] };
      i++;
      j++;
    } else if (
      j >= n ||
      (i < was.length && common[i + 1]![j]! >= common[i]![j + 1]!)
    )
      run.dropped.push(was[i++]!);
    else run.added.push(now[j++]!);
  }
  runs.push(run);
  return runs;
}

/** `from` less each figure of `less`, one for one. */
function without(from: string[], less: string[]): string[] {
  const left = [...less];
  return from.filter((f) => {
    const k = left.indexOf(f);
    if (k === -1) return true;
    left.splice(k, 1);
    return false;
  });
}

/**
 * The figures one changed stretch moved, pooled: a figure that only moved
 * to another line of it moves none, and one that appears or goes moves one
 * unless the other side's page (`wasAll`, `nowAll`) shows that value.
 */
function pooled(d: string[], a: string[], wasAll: string[], nowAll: string[]) {
  const [lost, gained] = [without(d, a), without(a, d)];
  const paired = Math.min(lost.length, gained.length);
  const left = (side: string[], other: string[]) =>
    side.slice(paired).filter((f) => !other.includes(f));
  return [
    ...lost.slice(0, paired).map((f, k) => [f, gained[k]]),
    ...left(lost, nowAll).map((f) => [f, undefined]),
    ...left(gained, wasAll).map((f) => [undefined, f]),
  ];
}

/**
 * The figures a text changed (the file header has the rule). A changed
 * run that keeps its number of lines is compared line i with line i, and a
 * line that keeps its number of figures figure k with figure k, so two
 * figures that trade places move two. Any other run or line is pooled.
 * Two lines that swap whole are not seen.
 */
export function changedScreenFigures(
  before: string | null,
  after: string | null,
): { field: string; before: unknown; after: unknown }[] {
  const [was, now] = [before, after].map((t) => (t ?? "").split("\n"));
  const [wasAll, nowAll] = [figuresIn(was!), figuresIn(now!)];
  const lineByLine = (dropped: string[], added: string[]) =>
    dropped.flatMap((line, i) => {
      const [d, a] = [figuresIn([line]), figuresIn([added[i]!])];
      if (d.length !== a.length) return pooled(d, a, wasAll, nowAll);
      return d.flatMap((f, k) => (f === a[k] ? [] : [[f, a[k]]]));
    });
  return changedRuns(was!, now!)
    .flatMap(({ dropped, added }) =>
      dropped.length === added.length
        ? lineByLine(dropped, added)
        : pooled(figuresIn(dropped), figuresIn(added), wasAll, nowAll),
    )
    .map(([b, a]) => ({ field: "figure", before: b, after: a }));
}

/** A figure as the summary prints it: dollars for numbers. */
export function shown(v: unknown): string {
  if (v === undefined) return "(none)";
  if (typeof v === "number")
    return `$${v.toLocaleString("en-US", { maximumFractionDigits: 6 })}`;
  return JSON.stringify(v);
}

/** One summary line. */
export function summaryLine(c: FigureChange): string {
  return `household ${c.household}, ${c.source}, ${c.field}: ${shown(c.before)} → ${shown(c.after)}`;
}

const fileName = (file: string) => path.basename(file, path.extname(file));

/** The changes in a file of named figures (the file header has the rule). */
function namedChanges(
  file: string,
  before: unknown,
  after: unknown,
): FigureChange[] {
  const household = fileName(file);
  const keysOf = (...sides: unknown[]) => [
    ...new Set(sides.flatMap((s) => (isObject(s) ? Object.keys(s) : []))),
  ];
  const at = (side: unknown, key: string) =>
    isObject(side) ? side[key] : undefined;
  return keysOf(before, after).flatMap((page) => {
    const [was, now] = [at(before, page), at(after, page)];
    return keysOf(was, now).flatMap((name): FigureChange[] => {
      const [b, a] = [at(was, name), at(now, name)];
      const change = { household, source: page };
      if (b === undefined || a === undefined)
        return [{ ...change, field: name, before: b, after: a, shape: true }];
      return changedLeaves(b, a, name, " > ").map((l) => ({ ...change, ...l }));
    });
  });
}

/** Text with a space is prose; a value without one (`"on_track"`) is a code. */
const isProse = (v: unknown): v is string =>
  typeof v === "string" && /\s/.test(v);

/** The changes in one recorded file, from its two texts (null: absent). */
export function fileChanges(
  file: string,
  beforeText: string | null,
  afterText: string | null,
): FigureChange[] {
  const parse = (t: string | null): unknown =>
    t === null ? undefined : JSON.parse(t);
  if (NAMED_FIGURES.test(file))
    return namedChanges(file, parse(beforeText), parse(afterText));
  const leaves = file.endsWith(".txt")
    ? changedScreenFigures(beforeText, afterText)
    : changedLeaves(parse(beforeText), parse(afterText)).flatMap((l) => {
        if (l.before === undefined || l.after === undefined)
          return [{ ...l, shape: true as const }];
        if (isProse(l.before) && isProse(l.after))
          return changedScreenFigures(l.before, l.after).map((f) => ({
            ...f,
            field: l.field,
          }));
        return [l];
      });
  return leaves.map((l) => ({
    household: path.relative(RECORDED, path.dirname(file)),
    source: fileName(file),
    ...l,
    field: l.field || "(whole file)",
  }));
}

/**
 * What moved and in how many recorded files; apart, the fields that
 * appeared or went and the files added or removed whole, which move none.
 */
export interface Measure {
  changes: FigureChange[];
  shapes: FigureChange[];
  files: number;
  added: string[];
  removed: string[];
}

/** A recorded file's text on each side; null where the side has none. */
type Sides = (file: string) => [string | null, string | null];

/** The figures the listed recorded files moved, given both sides' texts. */
export function measureFiles(files: string[], sides: Sides): Measure {
  const m: Measure = {
    changes: [],
    shapes: [],
    files: 0,
    added: [],
    removed: [],
  };
  for (const f of files.filter((f) => /\.(json|txt)$/.test(f))) {
    const [before, after] = sides(f);
    if (before === null) m.added.push(f);
    else if (after === null) m.removed.push(f);
    else {
      m.files++;
      for (const c of fileChanges(f, before, after))
        (c.shape ? m.shapes : m.changes).push(c);
    }
  }
  return m;
}

/**
 * Every figure the recorded files moved from `from` to `to`, or to the
 * working tree when `to` is undefined.
 */
export function measure(git: Git, from: string, to?: string): Measure {
  // A renamed file is its old path removed and its new path added.
  const files = git(
    "diff",
    "--no-renames",
    "--name-only",
    from,
    ...(to === undefined ? [] : [to]),
    "--",
    ...BASELINE_DIRS,
  ).split("\n");
  const now = (f: string): string | null => {
    if (to !== undefined) return textAtRev(git, to, f);
    const abs = path.join(ROOT, f);
    return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
  };
  return measureFiles(files, (f) => [textAtRev(git, from, f), now(f)]);
}

/** The count line, as a figure commit's body quotes it. */
export const countLine = (m: Measure, rev: string) =>
  `${m.changes.length} figure(s) moved in ${m.files} baseline file(s) since ${rev}.`;

const git: Git = (...args) =>
  execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 30,
    stdio: ["ignore", "pipe", "pipe"],
  });

/** The rev and the line cap, read from the arguments in any order. */
export function parseArgs(args: string[]): { rev: string; limit: number } {
  const limitAt = args.indexOf("--limit");
  const limit = limitAt >= 0 ? Number(args[limitAt + 1]) : 200;
  // Without --limit, limitAt + 1 is 0: compare against -1 so the first
  // argument (the rev) is never mistaken for the limit's value.
  const valueAt = limitAt >= 0 ? limitAt + 1 : -1;
  const rev =
    args.find((a, i) => !a.startsWith("--") && i !== valueAt) ?? "HEAD";
  return { rev, limit };
}

function main() {
  const { rev, limit } = parseArgs(process.argv.slice(2));
  const m = measure(git, rev);
  for (const c of m.changes.slice(0, limit)) console.log(summaryLine(c));
  if (m.changes.length > limit)
    console.log(
      `… ${m.changes.length - limit} more (--limit ${m.changes.length})`,
    );
  console.log(countLine(m, rev));
  for (const c of m.shapes.slice(0, limit)) console.log(summaryLine(c));
  if (m.shapes.length > 0)
    console.log(
      `${m.shapes.length} field(s) appeared or went, which move no figure.`,
    );
  if (m.added.length + m.removed.length > 0)
    console.log(
      `${m.added.length} baseline file(s) added and ${m.removed.length} removed whole, which move no figure.`,
    );
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
)
  main();
