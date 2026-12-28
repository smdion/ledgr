/**
 * A printout takes the light theme whatever the screen shows: nothing that
 * makes a page dark (the `.dark` rules, the `dark:` variant) applies to the
 * print medium. happy-dom has no print medium, so the CSS itself is read.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import postcss, { type AtRule, type Node, type Rule } from "postcss";
import { chartTheme } from "@/lib/utils/chart-theme";

const CSS = postcss.parse(
  fs.readFileSync(path.resolve(__dirname, "../../src/app/globals.css"), "utf8"),
);

/** The selectors and at-rules `node` sits in, itself included. */
function around(node: Node): string[] {
  const found: string[] = [];
  for (let at: Node | undefined = node; at; at = at.parent) {
    if (at.type === "rule") found.push((at as Rule).selector);
    if (at.type === "atrule") {
      const { name, params } = at as AtRule;
      found.push(`@${name} ${params}`);
    }
  }
  return found;
}

describe("print theme", () => {
  it("keeps every .dark declaration off the print medium", () => {
    let dark = 0;
    const printed: string[] = [];
    CSS.walkDecls((decl) => {
      const context = around(decl);
      if (!context.some((s) => /\.dark\b/.test(s))) return;
      dark += 1;
      // A .dark rule inside the print rules sets light values back.
      if (!context.some((s) => /^@media (screen|print)$/.test(s)))
        printed.push(`${decl.prop} (line ${decl.source?.start?.line})`);
    });
    expect(dark).toBeGreaterThan(100);
    expect(printed).toEqual([]);
  });

  it("sets back the axis colours a dark chart is drawn in", () => {
    const { axis, axisLine } = chartTheme(true);
    const css = CSS.toString();
    expect(css).toContain(`text[fill="${axis}"]`);
    expect(css).toContain(`[stroke="${axisLine}"]`);
  });

  it("keeps the dark: variant off the print medium", () => {
    const variants: AtRule[] = [];
    CSS.walkAtRules(/^(custom-)?variant$/, (rule) => {
      if (rule.params.startsWith("dark")) variants.push(rule);
    });
    expect(variants).toHaveLength(1);
    expect(variants[0]!.toString()).toContain("@media screen");
  });
});
