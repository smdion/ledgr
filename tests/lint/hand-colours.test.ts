/**
 * Hand-written colours only fall (tokens: src/app/globals.css). Three counts over
 * src/components and src/app, held in scripts/ratchets/hand-colours.json:
 *   hex          — a hex colour literal;
 *   fixedShades  — a palette shade the dark remap in globals.css misses, so
 *                  it keeps one value in both modes;
 *   whiteOnColour — a line pairing text-white with a palette fill, which
 *                  the remap lightens in dark (read the solid tokens).
 * A count that falls is lowered in the same commit; check:ratchets holds it.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const COUNTS_FILE = "scripts/ratchets/hand-colours.json";

type HandColours = { hex: number; fixedShades: number; whiteOnColour: number };

const HUES =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const SHADE = new RegExp(
  `(?:^|[\\s"'\`:])(?:bg|text|border|ring|from|to|via|fill|stroke|outline|divide|decoration|shadow|accent|caret|placeholder)-(${HUES})-(\\d{2,3})(?![\\d-])`,
  "g",
);
const FILL = new RegExp(`\\bbg-(?:${HUES})-\\d{2,3}\\b`);
const HEX = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;

/** The shades globals.css remaps per mode (`--c-<hue>-<shade>` in :root). */
function remapped(): Set<string> {
  const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
  return new Set([...css.matchAll(/--c-([a-z]+-\d+):/g)].map((m) => m[1]!));
}

function* sourceFiles(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* sourceFiles(full);
    else if (/\.tsx?$/.test(e.name)) yield full;
  }
}

export function countHandColours(
  text: string,
  remap: Set<string>,
): HandColours {
  const found: HandColours = { hex: 0, fixedShades: 0, whiteOnColour: 0 };
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;
    found.hex += line.match(HEX)?.length ?? 0;
    for (const m of line.matchAll(SHADE))
      if (!remap.has(`${m[1]}-${m[2]}`)) found.fixedShades += 1;
    if (/\btext-white\b/.test(line) && FILL.test(line))
      found.whiteOnColour += 1;
  }
  return found;
}

describe("hand-written colours", () => {
  const remap = remapped();
  const found: HandColours = { hex: 0, fixedShades: 0, whiteOnColour: 0 };
  for (const dir of ["src/components", "src/app"])
    for (const file of sourceFiles(path.join(ROOT, dir))) {
      const counts = countHandColours(fs.readFileSync(file, "utf8"), remap);
      found.hex += counts.hex;
      found.fixedShades += counts.fixedShades;
      found.whiteOnColour += counts.whiteOnColour;
    }
  const recorded = JSON.parse(
    fs.readFileSync(path.join(ROOT, COUNTS_FILE), "utf8"),
  ) as HandColours;

  it.each(["hex", "fixedShades", "whiteOnColour"] as const)(
    "%s doesn't rise",
    (key) => {
      expect(
        found[key],
        `${key}: ${found[key]}, ${recorded[key]} recorded in ${COUNTS_FILE}: read a token (src/app/globals.css)`,
      ).toBeLessThanOrEqual(recorded[key]);
    },
  );

  it.each(["hex", "fixedShades", "whiteOnColour"] as const)(
    "%s is recorded once it falls",
    (key) => {
      expect(
        found[key],
        `${key}: ${found[key]}: lower ${COUNTS_FILE} to it in this commit`,
      ).toBeGreaterThanOrEqual(recorded[key]);
    },
  );
});

describe("countHandColours", () => {
  it("counts each kind, skips comments and remapped shades", () => {
    const remap = new Set(["blue-600"]);
    const text = [
      `const a = "#1d4ed8";`,
      `<div className="bg-blue-600 text-white" />`,
      `<p className="text-sky-400 bg-blue-600/20" />`,
      `// text-sky-400 #fff`,
    ].join("\n");
    expect(countHandColours(text, remap)).toEqual({
      hex: 1,
      fixedShades: 1,
      whiteOnColour: 1,
    });
  });
});
