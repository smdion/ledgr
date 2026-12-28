/**
 * The JSON ratchets: the ESLint suppressions files, the calculation-register
 * baseline and the counts files (COUNT_FILES), each compared with its base
 * copy.
 */
import { members } from "./moves";
import { named, type Rise } from "./rise";

/** The axe baseline's keys are pages (`e2e-b/budget`), not paths. */
export const AXE_FILE = "tests/accessibility/axe-baseline.json";
export const SUPPRESSION_FILES = [
  "eslint-suppressions.json",
  "eslint-suppressions-typed.json",
  AXE_FILE,
];
export const REGISTER_FILE = "scripts/calculation-register-baseline.json";
/** scripts/check-duplicates.ts's totals: jscpd's copied blocks and lines. */
export const DUPLICATES_FILE = "scripts/ratchets/duplicates.json";
/** tests/lint/procedure-doc-comments.test.ts's count. */
export const UNDOCUMENTED_FILE =
  "scripts/ratchets/undocumented-procedures.json";
/** scripts/check-page-work.ts's SQL statements and engine runs per page and pass. */
export const PAGE_WORK_FILE = "scripts/ratchets/page-work.json";
/** tests/lint/hand-colours.test.ts's counts of hand-written colours. */
export const HAND_COLOURS_FILE = "scripts/ratchets/hand-colours.json";

export type Suppressions = Record<string, Record<string, { count: number }>>;

/**
 * No rule's count rises in a file, or across the files of a move or split.
 * The axe baseline's pages are named in a trailer as words, with the rule.
 */
export function suppressionRises(
  file: string,
  base: Suppressions,
  head: Suppressions,
  group: (file: string) => string,
): Rise[] {
  const totals = (side: Suppressions) => {
    const sums = new Map<string, number>();
    for (const [f, rules] of Object.entries(side))
      for (const [rule, { count }] of Object.entries(rules)) {
        const key = `${group(f)}\0${rule}`;
        sums.set(key, (sums.get(key) ?? 0) + count);
      }
    return sums;
  };
  const was = totals(base);
  const rises: Rise[] = [];
  for (const [key, count] of totals(head)) {
    const before = was.get(key) ?? 0;
    if (count <= before) continue;
    const [g, rule] = key.split("\0") as [string, string];
    const files = members(Object.keys(head), group, g).filter(
      (f) => head[f]![rule],
    );
    const keys = members(Object.keys(base), group, g).concat(files);
    rises.push({
      file,
      id: `${file}\0${rule} in ${files.join(", ")}`,
      text: `${rule} in ${files.join(", ")}: ${count}, ${before} at the base`,
      by: count - before,
      entry:
        file === AXE_FILE
          ? { paths: [], names: [[...new Set(keys)], [rule]] }
          : { paths: keys, names: [[rule]] },
    });
  }
  return rises;
}

export type Register = {
  risk: Record<string, string>;
  highRiskWithoutIndependentTest: string[];
  exportsWithoutRow: string[];
};
const RISK_ORDER: Record<string, number> = { H: 3, M: 2, L: 1 };

/**
 * The register's lists only shrink and no row's risk is lowered. An export
 * that moved keeps its entry: a new `file:symbol` is matched by a removed
 * entry for the same symbol.
 */
/** `src/a/b.ts:sym` → `b.ts`: a register trailer names the file and the export. */
const basename = (e: string) => {
  const file = e.slice(0, e.lastIndexOf(":"));
  return file.slice(file.lastIndexOf("/") + 1);
};

export function registerRises(base: Register, head: Register): Rise[] {
  const rises: Rise[] = [];
  for (const [id, risk] of Object.entries(head.risk)) {
    const before = base.risk[id];
    if (before && (RISK_ORDER[risk] ?? 0) < (RISK_ORDER[before] ?? 0))
      rises.push(
        named(REGISTER_FILE, `risk ${id}`, `${id}: risk ${before} → ${risk}`, [
          id,
        ]),
      );
  }
  const wasHigh = new Set(base.highRiskWithoutIndependentTest);
  for (const id of head.highRiskWithoutIndependentTest)
    if (!wasHigh.has(id))
      rises.push(
        named(
          REGISTER_FILE,
          `high ${id}`,
          `${id}: added to highRiskWithoutIndependentTest`,
          [id],
        ),
      );
  const now = new Set(head.exportsWithoutRow);
  const symbol = (e: string) => e.slice(e.lastIndexOf(":") + 1);
  const freed = new Map<string, number>();
  for (const e of base.exportsWithoutRow)
    if (!now.has(e)) freed.set(symbol(e), (freed.get(symbol(e)) ?? 0) + 1);
  const was = new Set(base.exportsWithoutRow);
  for (const e of head.exportsWithoutRow) {
    if (was.has(e)) continue;
    const left = freed.get(symbol(e)) ?? 0;
    if (left > 0) freed.set(symbol(e), left - 1);
    else
      rises.push({
        ...named(REGISTER_FILE, e, `${e}: added to exportsWithoutRow`, [
          symbol(e),
        ]),
        entry: { paths: [], names: [[basename(e)], [symbol(e)]] },
      });
  }
  return rises;
}

export type Duplicates = { blocks: number; lines: number };
export type Undocumented = { procedures: number };
export type Counts = Record<string, number>;

/** Each counts file, and how its failure names a count (its key). */
export const COUNT_FILES: Record<string, (key: string) => string> = {
  [DUPLICATES_FILE]: (key) => `copied ${key}`,
  [UNDOCUMENTED_FILE]: () => "procedures without a doc comment",
  [PAGE_WORK_FILE]: (key) => `page work ${key}`,
  [HAND_COLOURS_FILE]: (key) => `hand-written colours: ${key}`,
};

/** No count rises; a file or a count the base doesn't have yet starts it. */
export function countRises(
  file: string,
  base: Counts | undefined,
  head: Counts | undefined,
): Rise[] {
  if (!base || !head) return [];
  const label = COUNT_FILES[file] ?? ((key: string) => key);
  return Object.entries(head).flatMap(([key, count]) => {
    const was = base[key];
    if (was === undefined || count <= was) return [];
    const text = `${label(key)}: ${count}, ${was} at the base`;
    return [named(file, key, text, [key], count - was)];
  });
}
