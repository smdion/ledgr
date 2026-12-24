/**
 * The colour tokens in globals.css pass WCAG AA (4.5:1) where text sits on
 * them, in both modes: the text tokens on a card, on-solid on every solid
 * fill, a Callout's title and body on its tint, and a figure's status
 * shades on a card. happy-dom computes no colours, so axe can't check these.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const CSS = fs.readFileSync(
  path.resolve(__dirname, "../../src/app/globals.css"),
  "utf8",
);

/** The custom properties of the first block that opens with `selector {`. */
function block(selector: string): Map<string, string> {
  const start = CSS.indexOf(`\n${selector} {`);
  const body = CSS.slice(start, CSS.indexOf("\n}", start));
  return new Map(
    [...body.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [
      m[1]!,
      m[2]!.trim(),
    ]),
  );
}

const LIGHT = block(":root");
const DARK = new Map([...LIGHT, ...block(".dark")]);

function rgb(value: string): [number, number, number] {
  if (value.startsWith("#")) {
    const h = value.slice(1);
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [
      number,
      number,
      number,
    ];
  }
  return value.split(/\s+/).map(Number) as [number, number, number];
}

function luminance(value: string): number {
  const [r, g, b] = rgb(value).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function ratio(tokens: Map<string, string>, fg: string, bg: string): number {
  const a = luminance(tokens.get(fg)!);
  const b = luminance(tokens.get(bg)!);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const MODES = [
  ["light", LIGHT],
  ["dark", DARK],
] as const;

const PAIRS: [string, string][] = [
  ...["primary", "secondary", "muted", "faint"].map((t): [string, string] => [
    `text-${t}`,
    "surface-primary",
  ]),
  ["text-primary", "surface-elevated"],
  ["text-secondary", "surface-elevated"],
  ...["accent", "danger", "warning", "success"].flatMap(
    (s): [string, string][] => [
      ["on-solid", `solid-${s}`],
      ["on-solid", `solid-${s}-hover`],
    ],
  ),
  ["on-solid", "solid-accent-deep"],
  ...["blue", "amber", "red", "green"].flatMap((hue): [string, string][] => [
    [`c-${hue}-800`, `c-${hue}-50`],
    ["text-secondary", `c-${hue}-50`],
  ]),
  ...["c-green-700", "c-amber-800", "c-red-700"].map(
    (shade): [string, string] => [shade, "surface-primary"],
  ),
];

describe("token contrast (WCAG AA 4.5:1)", () => {
  for (const [mode, tokens] of MODES)
    it.each(PAIRS)(`${mode}: %s on %s`, (fg, bg) => {
      expect(ratio(tokens, fg, bg)).toBeGreaterThanOrEqual(4.5);
    });

  it("the solid fills keep one value in both modes", () => {
    const dark = block(".dark");
    expect([...dark.keys()].filter((k) => /solid/.test(k))).toEqual([]);
  });
});
