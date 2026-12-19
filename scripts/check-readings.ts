/**
 * Readings reach every surface (CI blocks on this; RULES § Single Computation
 * Path). Every `readings.` query is a reading; `getCoastFire` is the topic
 * `coastFire`. readings-gaps.json holds `gaps` (topics the chat lacks) and
 * `otherQueries` (the chat's queries that aren't readings). It fails when:
 *
 * 1. a reading has no chat tool and its topic isn't a listed gap;
 * 2. a listed gap is served by a chat tool, or is listed twice;
 * 3. a chat tool calls a query that is neither a reading nor in `otherQueries`,
 *    or an `otherQueries` entry has no tool;
 * 4. a reading a tool serves has no contract test, tests/readings/<topic>.test.ts
 *    (kebab-case), that imports tests/readings/contract.ts;
 * 5. with `--base <git ref>`, either list has an entry new since that ref and no
 *    commit adding it carries a `Readings-gap: owner` trailer;
 * 6. a registry reading's card or its marker, or a gap's page, is wrong
 *    (scripts/reading-coverage.ts).
 *
 * The chat's tools are the readings registry's (src/server/readings/registry.ts)
 * and the hand-written ones tools/index.ts registers.
 *
 * Usage: pnpm check:readings [--base origin/main]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { PAGE_CONTENTS } from "@/lib/config/page-contents";
import { READINGS } from "@/server/readings/registry";
import { trailerValues, type Git } from "./check-commit";
import { readRouterCatalog } from "./gen-api-docs";
import { coverageProblems, readMarkers } from "./reading-coverage";
import { textAtRev } from "./text-at-rev";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const GAPS_FILE = "readings-gaps.json";

/** A topic the chat can't read yet: its page, any other page that shows it, its headline. */
export type Gap = {
  topic: string;
  page: string;
  alsoOn?: string[];
  headline: string;
};
export type Lists = { gaps: Gap[]; otherQueries: string[] };

/** `projection.readings.getCoastFire` → `coastFire`; undefined for another query. */
export function topicOf(procedure: string): string | undefined {
  const name = /(?:^|\.)readings\.(\w+)$/
    .exec(procedure)?.[1]
    ?.replace(/^(get|list|compute)(?=[A-Z])/, "");
  return name && name[0]!.toLowerCase() + name.slice(1);
}

export function contractTestOf(topic: string): string {
  const kebab = topic.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return `tests/readings/${kebab}.test.ts`;
}

/** Every failure line for the readings, the tools' queries and the gaps. */
export function readingProblems({
  procedures,
  toolQueries,
  gaps,
  otherQueries,
  readTest,
}: {
  /** The app router's query paths. */
  procedures: readonly string[];
  /** Each registered chat tool's `procedure` (null for one that calls no query). */
  toolQueries: readonly (string | null)[];
  gaps: readonly Gap[];
  otherQueries: readonly string[];
  /** A test file's text, or null when there is none. */
  readTest: (file: string) => string | null;
}): string[] {
  const errors: string[] = [];
  const called = new Set(toolQueries.filter((q): q is string => q !== null));
  const served = new Set([...called].flatMap((q) => topicOf(q) ?? []));
  const listed = new Set<string>();
  for (const { topic, page, headline } of gaps) {
    if (!topic || !page || !headline)
      errors.push(
        `${GAPS_FILE}: an entry needs a topic, a page and a headline`,
      );
    if (listed.has(topic))
      errors.push(`${GAPS_FILE}: "${topic}" is listed twice`);
    listed.add(topic);
    if (served.has(topic))
      errors.push(
        `${GAPS_FILE}: "${topic}" now has a chat tool: delete its entry`,
      );
  }
  for (const procedure of procedures) {
    const topic = topicOf(procedure);
    if (topic && !served.has(topic) && !listed.has(topic))
      errors.push(
        `${procedure}: no chat tool calls this reading. Add the tool; a gap in ${GAPS_FILE} needs the owner`,
      );
  }
  for (const query of called)
    if (!topicOf(query) && !otherQueries.includes(query))
      errors.push(`chat tool query ${query}: a new tool calls a reading`);
  for (const query of otherQueries)
    if (!called.has(query))
      errors.push(
        `${GAPS_FILE}: no chat tool calls ${query}: delete it from otherQueries`,
      );
  for (const topic of served)
    if (!readTest(contractTestOf(topic))?.includes('from "./contract"'))
      errors.push(
        `${topic}: its contract test ${contractTestOf(topic)} is missing or doesn't import ./contract`,
      );
  return errors;
}

/** One commit that touched the gaps list: its message, and the list before and after. */
export type GapCommit = {
  message: string;
  before: string[] | null;
  after: string[];
};

/** Entries new since the base (`commits` oldest first) that no owner trailer covers. */
export function unapprovedGaps(
  now: readonly string[],
  atBase: readonly string[] | null,
  commits: readonly GapCommit[],
): string[] {
  const start = new Set(atBase ?? commits[0]?.after ?? now);
  const approved = new Set(
    commits
      .filter((c) =>
        trailerValues(c.message, "Readings-gap").some((v) =>
          /^owner\b/.test(v),
        ),
      )
      .flatMap((c) => c.after.filter((t) => !c.before?.includes(t))),
  );
  return now
    .filter((topic) => !start.has(topic) && !approved.has(topic))
    .map(
      (topic) =>
        `${GAPS_FILE}: "${topic}" is a new entry. Both lists only shrink; the owner's OK is a "Readings-gap: owner" trailer`,
    );
}

/** Each hand-written tool `index.ts` registers, by its `procedure` (null: it calls no query). */
export function registeredToolQueries(
  read: (file: string) => string,
  indexFile = "src/server/tools/index.ts",
): (string | null)[] {
  const parse = (file: string) =>
    ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
  const index = parse(indexFile);
  const imports = new Map<string, { file: string; name: string }>();
  let registered: ts.NodeArray<ts.Expression> | undefined;
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const from = (node.moduleSpecifier as ts.StringLiteral).text;
      const bindings = node.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings))
        for (const el of bindings.elements)
          imports.set(el.name.text, {
            file: path.posix.join(path.posix.dirname(indexFile), `${from}.ts`),
            name: (el.propertyName ?? el.name).text,
          });
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(index) === "createToolRegistry"
    ) {
      const list = node.arguments[0];
      if (list && ts.isArrayLiteralExpression(list)) registered = list.elements;
    }
    ts.forEachChild(node, visit);
  };
  visit(index);
  if (!registered)
    throw new Error(`${indexFile}: no createToolRegistry([...]) list`);
  // The readings registry's generated tools: main reads their queries from the registry.
  const handWritten = registered.filter(
    (element) =>
      !(
        ts.isSpreadElement(element) &&
        element.expression.getText(index) === "readingTools"
      ),
  );
  return handWritten.map((element) => {
    const from = imports.get(element.getText(index));
    if (!from)
      throw new Error(
        `${indexFile}: ${element.getText(index)} isn't a named import`,
      );
    return procedureOfTool(parse(from.file), from.name);
  });
}

/** The `procedure` of one exported tool: a `defineTool({...})` or a `{...}`. */
function procedureOfTool(file: ts.SourceFile, name: string): string | null {
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const d of statement.declarationList.declarations) {
      if (d.name.getText(file) !== name || !d.initializer) continue;
      const spec = ts.isCallExpression(d.initializer)
        ? d.initializer.arguments[0]
        : d.initializer;
      if (!spec || !ts.isObjectLiteralExpression(spec)) continue;
      for (const p of spec.properties) {
        if (!ts.isPropertyAssignment(p)) continue;
        if (p.name.getText(file) !== "procedure") continue;
        if (ts.isStringLiteral(p.initializer)) return p.initializer.text;
        if (p.initializer.kind === ts.SyntaxKind.NullKeyword) return null;
      }
    }
  }
  throw new Error(`${file.fileName}: ${name} has no literal \`procedure\``);
}

/** Every entry of both shrink-only lists, by name. */
const entriesOf = ({ gaps, otherQueries }: Lists) => [
  ...gaps.map((g) => g.topic),
  ...otherQueries,
];
const entriesIn = (text: string) => entriesOf(JSON.parse(text) as Lists);

/** The commits since `base` that touched the gaps list, oldest first. */
function gapCommits(git: Git, base: string): GapCommit[] {
  const log = git(
    "log",
    "--reverse",
    "--format=%H%x00%B%x1e",
    `${base}..HEAD`,
    "--",
    GAPS_FILE,
  );
  const listAt = (rev: string) => {
    const text = textAtRev(git, rev, GAPS_FILE);
    return text === null ? null : entriesIn(text);
  };
  return log
    .split("\x1e")
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [sha = "", message = ""] = record.split("\x00");
      return { message, before: listAt(`${sha}^`), after: listAt(sha) ?? [] };
    });
}

function main(argv: string[]): number {
  const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
  const lists = JSON.parse(read(GAPS_FILE)) as Lists;
  const procedures = readRouterCatalog(path.join(ROOT, "src/server/routers"))
    .filter((p) => p.kind === "query")
    .map((p) => p.path);
  const errors = readingProblems({
    procedures,
    toolQueries: [
      ...READINGS.map((entry) => entry.procedure),
      ...registeredToolQueries(read),
    ],
    ...lists,
    readTest: (file) =>
      fs.existsSync(path.join(ROOT, file)) ? read(file) : null,
  });
  errors.push(
    ...coverageProblems({
      entries: READINGS,
      pages: PAGE_CONTENTS,
      markers: readMarkers(ROOT),
      gaps: lists.gaps,
    }),
  );

  const baseIdx = argv.indexOf("--base");
  const base = baseIdx >= 0 ? argv[baseIdx + 1] : undefined;
  if (base) {
    const git: Git = (...args) =>
      execFileSync("git", args, {
        cwd: ROOT,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
    // An unknown ref fails here rather than reading as "no list at the base".
    git("rev-parse", "--verify", `${base}^{commit}`);
    const atBase = textAtRev(git, base, GAPS_FILE);
    errors.push(
      ...unapprovedGaps(
        entriesOf(lists),
        atBase === null ? null : entriesIn(atBase),
        gapCommits(git, base),
      ),
    );
  }

  if (errors.length > 0) {
    console.error(errors.join("\n"));
    return 1;
  }
  console.log(
    `Readings: ${procedures.filter(topicOf).length} readings (${READINGS.length} in the registry), ${lists.gaps.length} listed gaps, ${lists.otherQueries.length} other queries, no unlisted or stale one.`,
  );
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
