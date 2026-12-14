/**
 * The check every chat tool's answer passes: each number and yes/no it sends
 * has a meaning beside it (a figure's `means`, or its table's `legend`), and
 * each meaning's glossary term and CALCULATIONS row exist in the docs.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Keys that are the answer's own frame, not a figure: the outcome's `ok`, a
 *  tool's `ready`, explain_calculation's `found`, and an envelope's answer
 *  `leads` and `asOf` (the plan's first year and ages: what "today" is). */
const FRAME_KEYS = new Set(["ok", "ready", "found", "leads", "asOf"]);

const docsDir = join(__dirname, "../../../docs");
const glossaryTerms = new Set(
  [
    ...readFileSync(join(docsDir, "GLOSSARY.md"), "utf8").matchAll(
      /^\| \*\*(.+?)\*\*/gm,
    ),
  ].map((m) => m[1]),
);
const calculationRows = new Set(
  [
    ...readFileSync(join(docsDir, "CALCULATIONS.md"), "utf8").matchAll(
      /^\| ([A-Z]+-\d+) \|/gm,
    ),
  ].map((m) => m[1]),
);

type Node = unknown;

function isRecord(node: Node): node is Record<string, unknown> {
  return typeof node === "object" && node !== null && !Array.isArray(node);
}

/** A meaning's own faults: a glossary term or row the docs don't have. */
function meaningFaults(path: string, meaning: Record<string, unknown>) {
  const faults: string[] = [];
  const { glossary, calculation } = meaning;
  if (typeof glossary === "string" && !glossaryTerms.has(glossary))
    faults.push(`${path}: glossary term "${glossary}" is not in GLOSSARY.md`);
  if (typeof calculation === "string" && !calculationRows.has(calculation))
    faults.push(`${path}: row "${calculation}" is not in CALCULATIONS.md`);
  return faults;
}

/** Every path in `content` that sends a number or yes/no with no meaning,
 *  or a meaning that points at a term or row the docs lack. */
export function unexplainedFigures(
  content: Node,
  path = "$",
  key = "",
  columns: ReadonlySet<string> = new Set(),
): string[] {
  if (FRAME_KEYS.has(key)) return [];
  if (typeof content === "number" || typeof content === "boolean")
    return columns.has(key) ? [] : [path];
  if (Array.isArray(content))
    return content.flatMap((item, i) =>
      unexplainedFigures(item, `${path}[${i}]`, key, columns),
    );
  if (!isRecord(content)) return [];
  if (typeof content.means === "string") return meaningFaults(path, content);
  let inScope = columns;
  const faults: string[] = [];
  if (isRecord(content.legend)) {
    inScope = new Set([...columns, ...Object.keys(content.legend)]);
    for (const [column, meaning] of Object.entries(content.legend))
      if (isRecord(meaning))
        faults.push(...meaningFaults(`${path}.legend.${column}`, meaning));
  }
  for (const [k, v] of Object.entries(content))
    if (k !== "legend")
      faults.push(...unexplainedFigures(v, `${path}.${k}`, k, inScope));
  return faults;
}
