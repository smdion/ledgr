/** Where the headline figures are saved, and how: one file per household,
 *  one line per figure, so a moved figure is one line of the diff. */
import { expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Figure, Page, Value } from "./figures";

export type Pages = Record<string, Page>;

export const SAVED_DIRS = {
  figures: path.join(__dirname, "..", "__baseline__"),
  text: path.join(__dirname, "..", "__text__"),
};

/** The conversion variant's file (conversion-variant.test.ts): the year table
 *  only, so it sits outside the folder that holds whole households. */
export const CONVERSION_FILE = path.join(
  __dirname,
  "../__sync__/conversion/e2e-dc.json",
);

/** A household's saved figures; throws when it has none. */
export const savedFigures = (household: string): Pages =>
  readSaved(
    household === "e2e-dc"
      ? CONVERSION_FILE
      : path.join(SAVED_DIRS.figures, `${household}.json`),
  );

function readSaved(file: string): Pages {
  if (!fs.existsSync(file))
    throw new Error(`no baseline file ${path.relative(process.cwd(), file)}`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as Pages;
}

/** JSON with each figure on a line of its own, and each account's or
 *  person's part of one that has parts. */
function text(value: Figure | Pages, indent = ""): string {
  const isFigure = indent.length > 1;
  const isLine =
    value === null ||
    typeof value !== "object" ||
    Object.values(value).every((v) => v === null || typeof v !== "object");
  if (isFigure && isLine) return JSON.stringify(value);
  const inner = `${indent} `;
  const lines = Object.entries(value as Record<string, Figure>).map(
    ([key, v]) => `${inner}${JSON.stringify(key)}: ${text(v, inner)}`,
  );
  return `{\n${lines.join(",\n")}\n${indent}}`;
}

/** Every saved value by the name a failure should give it:
 *  "Retirement by year > Withdrawal > 2051". */
export function byName(figure: Figure | Pages, at = ""): Record<string, Value> {
  if (figure === null || typeof figure !== "object") return { [at]: figure };
  return Object.assign(
    {},
    ...Object.entries(figure).map(([key, value]) =>
      byName(value, at ? `${at} > ${key}` : key),
    ),
  ) as Record<string, Value>;
}

/** The figures must equal the saved file, or are written to it. `except`:
 *  the names not compared. */
export function expectSaved(
  file: string,
  pages: Pages,
  { write, except = [] }: { write: boolean; except?: string[] },
): void {
  if (write) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${text(pages)}\n`);
    return;
  }
  const compared = (from: Pages) =>
    Object.fromEntries(
      Object.entries(byName(from)).filter(([name]) => !except.includes(name)),
    );
  expect(compared(pages)).toEqual(compared(readSaved(file)));
}
