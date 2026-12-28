/**
 * Prints the long files and functions under src/, as a prompt to look for a
 * second idea in them. It never fails: length alone is not a defect.
 *
 *   pnpm check:file-size [<file>…]   (default: every file under src/)
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const FILE_LIMIT = 400;
const FUNCTION_LIMIT = 150;
/** Generated from the PostgreSQL schema by scripts/gen-sqlite-schema.ts. */
const GENERATED = /^src\/lib\/db\/(?:sqlite\/|schema-sqlite\.ts$)/;

/** Same count as `wc -l`. */
function countLines(text: string): number {
  const lines = text.split("\n").length;
  return text.endsWith("\n") ? lines - 1 : lines;
}

/** One line per thing in the file over its limit. */
export function longParts(file: string, text: string): string[] {
  const out: string[] = [];
  const lines = countLines(text);
  if (lines > FILE_LIMIT) out.push(`${file}: ${lines} lines`);
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const lineOf = (position: number) =>
    source.getLineAndCharacterOfPosition(position).line + 1;
  const visit = (node: ts.Node) => {
    if (ts.isFunctionLike(node) && "body" in node && node.body) {
      const start = lineOf(node.getStart(source));
      const length = lineOf(node.getEnd()) - start + 1;
      if (length > FUNCTION_LIMIT)
        out.push(`${file}:${start}: a function of ${length} lines`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

function main(args: string[]) {
  const files = (args.length > 0 ? args : fs.globSync("src/**/*.{ts,tsx}"))
    .map((f) => f.split(path.sep).join("/"))
    .filter(
      (f) =>
        /^src\/.*\.tsx?$/.test(f) && !GENERATED.test(f) && fs.existsSync(f),
    )
    .sort();
  const long = files.flatMap((f) => longParts(f, fs.readFileSync(f, "utf8")));
  for (const line of long) console.log(line);
  console.log(
    `Size: ${long.length} over ${FILE_LIMIT} lines a file or ${FUNCTION_LIMIT} a function (a warning, never a failure).`,
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main(process.argv.slice(2));
