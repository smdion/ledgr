/**
 * The chat's copy of the household-facing docs, built from the docs so it
 * never drifts: GLOSSARY's household sections as "Term: meaning" lines,
 * CALCULATIONS' rows (what, authority, status, gaps) with each section's
 * note and "Rules Ledgr doesn't model", the Methodology pages' text and
 * Help's sections on the chat's security and on how figures are checked.
 * Code names, doc sections, plan, finding and release references are left
 * out: the household reads this text.
 *
 *   pnpm docs:update  writes src/server/tools/generated/chat-docs.json and
 *                     the figure-check counts Help shows
 *   pnpm docs:verify  fails when either committed file is stale
 */
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  figureCheckExcerpts,
  methodologyExcerpts,
  securityExcerpts,
  type MethodologyExcerpt,
} from "./chat-docs-methodology";
import {
  CODE_NOTE,
  caseCounts,
  clauses,
  independentlyTested,
  notModelledRows,
  registerRows,
  sectionsOf,
  splitGaps,
} from "./calculations-tested";
import { FIGURE_CHECKS_PATH, figureChecks } from "./figure-checks";

export const CHAT_DOCS_PATH = "src/server/tools/generated/chat-docs.json";

/** GLOSSARY's sections a household reads; the rest are for contributors. */
const GLOSSARY_SECTIONS = [
  "Ledgr terms",
  "Account types",
  "Tax buckets",
  "Retirement / withdrawal",
  "Tax",
  "Health insurance",
  "Social Security",
];

/** An authority the docs describe in code terms. */
const FOR_CONTRIBUTORS_ONLY = "Set out in Ledgr's developer docs.";

/** A reference only a contributor can follow: a code name, a doc section,
 *  a plan or decision id, or a release. */
export const CONTRIBUTOR_REFERENCE =
  /`|\b(?:DESIGN|RULES|TESTING|CONTRIBUTING|FALLBACKS|DECISIONS|CALCULATIONS|ARCHITECTURE)\b|\bdecision [A-Z]+\d|\bowner decision\b|\broadmap\b|\bQ-[A-Z0-9]|\b[A-Z]{1,3}\d+[a-z]?\b|\bv\d+\.\d+|\bIn code\b|\b[\w-]+\/[\w-]+\/|\.(?:tsx?|md)\b|\b(?!cFIREsim\b)[a-z]+[A-Z]\w*/;

/** `text` without its parentheses that hold a contributor reference,
 *  innermost first; the ones kept are marked while the loop runs. */
function withoutReferencedAsides(text: string): string {
  let rest = text;
  for (let before = ""; before !== rest;) {
    before = rest;
    rest = rest.replace(/\s*\(([^()]*)\)/g, (group, inner: string) =>
      CONTRIBUTOR_REFERENCE.test(group)
        ? ""
        : group.replace(`(${inner})`, `\u0001${inner}\u0002`),
    );
  }
  return rest.replaceAll("\u0001", "(").replaceAll("\u0002", ")");
}

/** A cell with links, bold and footnote marks made plain, and without the
 *  asides holding a contributor reference. */
function plainText(cell: string): string {
  return withoutReferencedAsides(
    cell
      .replace(/\[\^[\w-]+\]/g, "")
      .replace(/\s*\(\s*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replaceAll("**", "")
      .replace(/<br\s*\/?>/g, " "),
  ).replace(/[,;]?\s*until (?:v\d[\w.]*|a later release)[^.;]*/g, "");
}

/** The docs' own words, in ones a household can be told. "(MAGI)" stays: the plain name is before
 *  it, as on screen (docs/GLOSSARY.md, "Plain names"). */
const PLAIN_WORDS: readonly [RegExp, string][] = [
  [/\bowner design\b/gi, "Ledgr's own rule"],
  [/(?<!\()\bMAGI\b|\bMAGI\b(?!\))/g, "modified adjusted gross income"],
];

function plainWords(text: string): string {
  return PLAIN_WORDS.reduce((out, [from, to]) => out.replace(from, to), text);
}

/** A cell without any clause holding a contributor reference. */
function householdClauses(cell: string): string {
  return clauses(plainText(cell))
    .filter((clause) => !CONTRIBUTOR_REFERENCE.test(clause))
    .join(" ")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/;$/, ".")
    .trim();
}

/** A cell as household text. */
export function householdText(cell: string): string {
  return plainWords(householdClauses(cell));
}

/** The glossary as `explain_ledgr` searches it, a term to a line. */
export function chatGlossary(glossary: string): string {
  const lines: string[] = [];
  for (const section of sectionsOf(glossary)) {
    if (!GLOSSARY_SECTIONS.includes(section.title)) continue;
    lines.push(`${section.title}:`);
    for (const row of section.rows) {
      // Two columns (Term, Meaning) or three (Key, Display label, Meaning).
      // The term stays as the screens write it (MAGI); its meaning is plain.
      const term = householdClauses(row.at(-2) ?? "");
      const meaning = householdText(row.at(-1) ?? "");
      if (term && meaning) lines.push(`- ${term}: ${meaning}`);
    }
  }
  return lines.join("\n");
}

/** An Authority cell's household text, keeping its kind (Ledgr's own rule,
 *  arithmetic) when the clause naming it was a contributor's. */
function authorityText(cell: string): string {
  const text = householdText(cell);
  const named = /^(Owner design|Arithmetic)\b/.exec(cell)?.[1];
  if (!named) return text || (cell.trim() ? FOR_CONTRIBUTORS_ONLY : "");
  const kind = plainWords(named);
  if (text.startsWith(kind)) return text;
  return text ? `${kind}: ${text}` : kind;
}

/** A row's Test and Tested cells as a sentence the chat can repeat. */
function testsText(cells: Record<string, string>): string {
  const { passing, expectedFailures } = caseCounts(cells);
  const cases = (count: number) =>
    `${count} test ${count === 1 ? "case" : "cases"} worked out by hand`;
  const known =
    passing > 0
      ? `${expectedFailures} more ${expectedFailures === 1 ? "is" : "are"}`
      : `${cases(expectedFailures)} ${expectedFailures === 1 ? "is" : "are"}`;
  const parts = [
    passing > 0 && `${cases(passing)} ${passing === 1 ? "passes" : "pass"}.`,
    expectedFailures > 0 && `${known} known to fail today.`,
    passing === 0 &&
      independentlyTested(cells) &&
      "A test compares it with an expected value worked out apart from Ledgr.",
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(" ");
  return cells.Test === "None"
    ? "No test holds it."
    : "Tested only against Ledgr: its tests hold Ledgr's own results or check a range.";
}

/** What a note about the code, not a limit a user can meet, looks like. */
export const DEVELOPER_NOTE =
  /\buntested\b|\bno (?:direct |engine )?tests?\b|\bfixtures?\b|\bcode comments?\b|\bin code\b|\bliterals?\b|\bhelpers?\b|\bin (?:a )?components?\b|\bUI branches\b|\btotals twice\b/i;

/** A Gaps cell's household text: its limits, never its `Code:` notes. A
 *  cell with only code notes reads "none known". */
function gapsText(cell: string): string {
  const { user } = splitGaps(cell);
  return householdText(user) || (cell.trim() ? "none known" : "");
}

/** What is wrong with each Gaps cell: a `Code:` mark inside a clause or
 *  with no note after it, or a user-part clause that holds a code name, a
 *  plan or release reference or a developer note. Move such a clause to a
 *  `Code: ` sentence, or reword it. A parenthesis holding a code name is
 *  dropped from the chat text, so it may stay. */
export function gapsProblems(doc: string): string[] {
  const problems: string[] = [];
  for (const { line, cells } of registerRows(doc)) {
    const cell = cells.Gaps ?? "";
    const where = `docs/CALCULATIONS.md:${line} ${cells.Id}`;
    for (const clause of clauses(cell.trim())) {
      if (CODE_NOTE.test(clause)) {
        if (!clause.replace(CODE_NOTE, "").trim())
          problems.push(`${where}: "Code:" holds no note.`);
      } else if (/\bCode:/.test(clause))
        problems.push(
          `${where}: "Code:" must start a sentence: ${clause.slice(0, 60)}`,
        );
      else {
        const text = plainText(clause);
        if (CONTRIBUTOR_REFERENCE.test(text) || DEVELOPER_NOTE.test(text))
          problems.push(
            `${where}: a code note in the user part (start it with "Code: "): ${clause.slice(0, 80)}`,
          );
      }
    }
  }
  return problems;
}

/** CALCULATIONS as explain_ledgr reads it. */
export function chatCalculations(calculations: string) {
  const sections = sectionsOf(calculations);
  const notes: Record<string, string> = {};
  const rows = [];
  for (const section of sections) {
    if (!/^[A-Z]+-\d+$/.test(section.rows[0]?.[0] ?? "")) continue;
    const note = householdText(section.note);
    if (note) notes[section.title] = note;
    // Id, Computes, Function, Authority, Status, …, Test, Tested, Gaps.
    for (const row of section.rows) {
      const [id = "", computes = "", , authority = "", status = ""] = row;
      rows.push({
        id,
        section: section.title,
        computes: householdText(computes),
        authority: authorityText(authority),
        status: householdText(status),
        tests: testsText({ Test: row.at(-3) ?? "", Tested: row.at(-2) ?? "" }),
        gaps: gapsText(row.at(-1) ?? ""),
      });
    }
  }
  const notModelled = notModelledRows(sections).map(
    ([rule = "", authority = "", affects = ""]) => ({
      rule: householdText(rule),
      authority: householdText(authority),
      affects: householdText(affects),
    }),
  );
  return { notes, rows, notModelled };
}

/** A Help page's excerpts as household text. */
function helpText(excerpts: MethodologyExcerpt[]) {
  return excerpts.map(({ heading, text }) => ({
    heading,
    text: text.flatMap((line) => householdText(line) || []),
  }));
}

/** Help's figure-check counts, from the docs under `root`. */
export function figureCheckCounts(root: string) {
  return figureChecks(
    fs.readFileSync(path.join(root, "docs", "CALCULATIONS.md"), "utf8"),
  );
}

/** The whole extract, from the docs under `root`. */
export function chatDocs(root: string) {
  const read = (file: string) =>
    fs.readFileSync(path.join(root, "docs", file), "utf8");
  return {
    glossary: chatGlossary(read("GLOSSARY.md")),
    calculations: chatCalculations(read("CALCULATIONS.md")),
    methodology: methodologyExcerpts().map((excerpt) => ({
      ...excerpt,
      text: excerpt.text.flatMap((line) => householdText(line) || []),
    })),
    security: helpText(securityExcerpts()),
    figureChecks: helpText(figureCheckExcerpts(figureCheckCounts(root))),
  };
}

/** Writes `built` to `file` with --update; else whether it is current. */
function current(root: string, file: string, built: unknown): boolean {
  const target = path.join(root, file);
  if (process.argv.includes("--update")) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(built, null, 2)}\n`);
    return true;
  }
  // Parsed, not bytes: the commit hook's prettier may re-wrap the file.
  const committed: unknown = fs.existsSync(target)
    ? JSON.parse(fs.readFileSync(target, "utf8"))
    : null;
  if (isDeepStrictEqual(committed, built)) return true;
  console.error(
    `${file} is stale: the docs changed. Run pnpm docs:update and commit it.`,
  );
  return false;
}

function main() {
  const root = process.cwd();
  const problems = gapsProblems(
    fs.readFileSync(path.join(root, "docs", "CALCULATIONS.md"), "utf8"),
  );
  if (problems.length > 0) {
    console.error(`${problems.join("\n")}\n${problems.length} problem(s).`);
    process.exit(1);
  }
  const countsCurrent = current(
    root,
    FIGURE_CHECKS_PATH,
    figureCheckCounts(root),
  );
  if (!current(root, CHAT_DOCS_PATH, chatDocs(root)) || !countsCurrent)
    process.exit(1);
}

if (process.argv[1]?.endsWith("gen-chat-docs.ts")) main();
