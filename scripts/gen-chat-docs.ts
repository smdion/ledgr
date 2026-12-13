/**
 * The chat's copy of the household-facing docs, built from the docs so it
 * never drifts: GLOSSARY's household sections as "Term: meaning" lines,
 * CALCULATIONS' rows (what, authority, status, gaps) with each section's
 * note and "Rules Ledgr doesn't model", the Methodology pages' text and
 * Help's section on the chat's security.
 * Code names, doc sections, plan, finding and release references are left
 * out: the household reads this text.
 *
 *   pnpm docs:update  writes src/server/tools/generated/chat-docs.json
 *   pnpm docs:verify  fails when the committed file is stale
 */
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { methodologyExcerpts, securityExcerpts } from "./chat-docs-methodology";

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
const NOT_MODELLED = "Rules Ledgr doesn't model";

/** A gap, or an authority, the docs describe in code terms. */
const GAP_FOR_CONTRIBUTORS =
  "Ledgr lists a known limit here, described for its developers only.";
const FOR_CONTRIBUTORS_ONLY = "Set out in Ledgr's developer docs.";

type Section = { title: string; note: string; rows: string[][] };

/** A document's `## ` sections: the prose before its table, and the
 *  table's rows (header and divider left out). */
export function sectionsOf(markdown: string): Section[] {
  const sections: Section[] = [];
  let current: Section | null = null;
  let inTable = false;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("## ")) {
      current = { title: line.slice(3).trim(), note: "", rows: [] };
      sections.push(current);
      inTable = false;
    } else if (!current) continue;
    else if (line.startsWith("|")) {
      const cells = line
        .trimEnd()
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((c) => c.trim().replaceAll("\\|", "|"));
      // The first row is the header, the second the divider.
      if (inTable && !cells.every((c) => /^:?-+:?$/.test(c)))
        current.rows.push(cells);
      inTable = true;
    } else if (!inTable && line.trim())
      current.note = `${current.note} ${line.trim()}`.trim();
  }
  return sections;
}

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

/** `text`'s sentences and semicolon clauses, never cut inside parentheses. */
function clauses(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    const ends =
      c === ";" || (c === "." && /^ [A-Z"]/.test(text.slice(i + 1, i + 3)));
    if (depth === 0 && ends && text[i + 1] === " ") {
      out.push(text.slice(start, i + 1));
      start = i + 2;
    }
  }
  return [...out, text.slice(start)];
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

/** A cell as household text: every clause holding a contributor reference
 *  is left out too. */
export function householdText(cell: string): string {
  return clauses(plainText(cell))
    .filter((clause) => !CONTRIBUTOR_REFERENCE.test(clause))
    .join(" ")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/;$/, ".")
    .trim();
}

/** The glossary as the chat's system prompt carries it. */
export function chatGlossary(glossary: string): string {
  const lines: string[] = [];
  for (const section of sectionsOf(glossary)) {
    if (!GLOSSARY_SECTIONS.includes(section.title)) continue;
    lines.push(`${section.title}:`);
    for (const row of section.rows) {
      // Two columns (Term, Meaning) or three (Key, Display label, Meaning).
      const term = householdText(row.at(-2) ?? "");
      const meaning = householdText(row.at(-1) ?? "");
      if (term && meaning) lines.push(`- ${term}: ${meaning}`);
    }
  }
  return lines.join("\n");
}

/** An Authority cell's household text, keeping its kind ("Owner design",
 *  "Arithmetic") when the clause naming it was a contributor's. */
function authorityText(cell: string): string {
  const text = householdText(cell);
  const kind = /^(Owner design|Arithmetic)\b/.exec(cell)?.[1];
  if (!kind) return text || (cell.trim() ? FOR_CONTRIBUTORS_ONLY : "");
  if (text.startsWith(kind)) return text;
  return text ? `${kind}: ${text}` : kind;
}

/** A Gaps cell's household text; it says so when a clause written in code
 *  terms was left out, so no gap goes missing unnoticed. */
function gapsText(cell: string): string {
  const text = householdText(cell);
  const dropped = clauses(plainText(cell)).some((clause) =>
    CONTRIBUTOR_REFERENCE.test(clause),
  );
  if (!dropped && (text || !cell.trim())) return text;
  return text ? `${text} ${GAP_FOR_CONTRIBUTORS}` : GAP_FOR_CONTRIBUTORS;
}

/** CALCULATIONS as explain_calculation reads it. */
export function chatCalculations(calculations: string) {
  const sections = sectionsOf(calculations);
  const notes: Record<string, string> = {};
  const rows = [];
  for (const section of sections) {
    if (!/^[A-Z]+-\d+$/.test(section.rows[0]?.[0] ?? "")) continue;
    const note = householdText(section.note);
    if (note) notes[section.title] = note;
    // Id, Computes, Function, Authority, Status, …, Gaps.
    for (const row of section.rows) {
      const [id = "", computes = "", , authority = "", status = ""] = row;
      rows.push({
        id,
        section: section.title,
        computes: householdText(computes),
        authority: authorityText(authority),
        status,
        gaps: gapsText(row.at(-1) ?? ""),
      });
    }
  }
  const notModelled = (
    sections.find((s) => s.title === NOT_MODELLED)?.rows ?? []
  ).map(([rule = "", authority = "", affects = ""]) => ({
    rule: householdText(rule),
    authority: householdText(authority),
    affects: householdText(affects),
  }));
  return { notes, rows, notModelled };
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
    security: securityExcerpts().map(({ heading, text }) => ({
      heading,
      text: text.flatMap((line) => householdText(line) || []),
    })),
  };
}

function main() {
  const root = process.cwd();
  const target = path.join(root, CHAT_DOCS_PATH);
  const built = chatDocs(root);
  if (process.argv.includes("--update")) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(built, null, 2)}\n`);
    return;
  }
  // Parsed, not bytes: the commit hook's prettier may re-wrap the file.
  const committed: unknown = fs.existsSync(target)
    ? JSON.parse(fs.readFileSync(target, "utf8"))
    : null;
  if (!isDeepStrictEqual(committed, built)) {
    console.error(
      `${CHAT_DOCS_PATH} is stale: the docs changed. Run pnpm docs:update and commit it.`,
    );
    process.exit(1);
  }
}

if (process.argv[1]?.endsWith("gen-chat-docs.ts")) main();
