/**
 * Theme audit.
 *
 * Static-string scan that flags hardcoded gray Tailwind utility classes
 * in component files. Prefer the centralized design tokens defined in
 * src/app/globals.css over raw bg-gray-N00 / text-gray-N00:
 *
 *   Surfaces (cards, panels, container fills):
 *     bg-surface-primary       — pure white / dark slate (the page bg)
 *     bg-surface-secondary     — gray-50  / dark slate
 *     bg-surface-elevated      — gray-100 / mid slate (cards)
 *     bg-surface-sunken        — gray-100 / dark slate (inset boxes)
 *     bg-surface-strong        — gray-200 / mid slate (slightly darker)
 *     bg-surface-divider       — gray-300 / slate-600 (dividers, inactive
 *                                dot indicators, "Other" pie slices —
 *                                visible against any surface above)
 *     bg-surface-emphasis      — gray-600 / slate-300 (high-contrast
 *                                accent fills like progress bar markers)
 *
 *   Text + borders: text-primary / text-secondary / text-muted /
 *     text-faint and border-default / border-subtle / border-strong.
 *
 * Why centralize:
 *
 *   1. The tokens auto-adapt to dark mode without dual classes
 *   2. Theme changes happen in one place (CSS variables in globals.css)
 *   3. Prevents the toggle.tsx-style regression where bg-gray-400 read
 *      fine in light mode but became invisible on certain dark surfaces
 *
 * Status colors (text-red-600, text-green-600, text-amber-800, etc.) are
 * NOT covered — those are intentional and shared across components.
 *
 * Escape hatch: add `// theme-audit-ok: <reason>` on or above the line
 * if a hardcoded gray is intentional (e.g., a one-off illustration).
 */

import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const SRC_DIR = path.resolve(__dirname, "../../src");

// Files that legitimately use raw color utilities, each with a reason;
// adding requires reviewer signoff. Empty today. An entry whose file is
// gone, or that holds no raw gray, fails (staleExemption).
const EXEMPT = new Set<string>([]);

// Patterns we flag. Tailwind gray-N00 utilities specifically — other
// colors (red/amber/green/blue) are usually status, not theme.
const GRAY_PATTERN =
  /\b(?:bg|text|border|hover:bg|hover:text|focus:bg|focus:text|focus:ring|dark:bg|dark:text|dark:border)-gray-\d{2,3}/;

interface ThemeViolation {
  file: string;
  line: number;
  snippet: string;
}

function* walkComponentFiles(dir: string): Generator<string> {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === ".next") continue;
      yield* walkComponentFiles(full);
    } else if (e.isFile() && /\.tsx$/.test(e.name)) {
      yield full;
    }
  }
}

function relPath(abs: string): string {
  return path.relative(path.resolve(__dirname, "../.."), abs);
}

/** The 1-based lines of `content` holding a raw gray utility: comment lines
 *  and lines on or up to 3 below a `theme-audit-ok` are passed. */
function grayLines(content: string): number[] {
  const lines = content.split("\n");
  const found: number[] = [];
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;
    const excusedBy = lines.slice(Math.max(0, i - 3), i + 1);
    if (excusedBy.some((l) => l.includes("theme-audit-ok"))) return;
    if (GRAY_PATTERN.test(line)) found.push(i + 1);
  });
  return found;
}

/** Why an EXEMPT entry is stale, from its file's text (null when the file
 *  is gone): gone, or it holds no raw gray. Null when it is still needed. */
function staleExemption(text: string | null): string | null {
  if (text === null) return "gone";
  return grayLines(text).length > 0 ? null : "no raw gray";
}

function findGrayViolations(): ThemeViolation[] {
  const violations: ThemeViolation[] = [];
  for (const file of walkComponentFiles(SRC_DIR)) {
    const rel = relPath(file);
    if (EXEMPT.has(rel)) continue;
    const content = fs.readFileSync(file, "utf8");
    const lines = content.split("\n");
    for (const line of grayLines(content)) {
      violations.push({
        file: rel,
        line,
        snippet: lines[line - 1]!.trim().slice(0, 100),
      });
    }
  }
  return violations;
}

describe("theme audit (M26 — centralize colors)", () => {
  it("no hardcoded *-gray-N00 utilities (use design tokens)", () => {
    const violations = findGrayViolations();
    if (violations.length > 0) {
      const summary = violations
        .slice(0, 30)
        .map((v) => `  ${v.file}:${v.line}\n    ${v.snippet}`)
        .join("\n");
      const more =
        violations.length > 30 ? `\n  …and ${violations.length - 30} more` : "";
      expect.fail(
        `Found ${violations.length} hardcoded gray utility classes in ` +
          `component files. Use design tokens from src/app/globals.css ` +
          `(bg-surface-*, text-primary, text-muted, border-default, etc.) ` +
          `instead. Add \`// theme-audit-ok: <reason>\` on or above the ` +
          `line if a hardcoded gray is intentional.\n\nViolations:\n${summary}${more}`,
      );
    }
  });

  it("the finder flags a planted gray and passes tokens, comments and the escape hatch", () => {
    expect(grayLines('<div className="p-2 bg-gray-200" />')).toEqual([1]);
    expect(grayLines('<p className="dark:text-gray-400" />')).toEqual([1]);
    expect(grayLines('<div className="bg-surface-elevated" />')).toEqual([]);
    expect(grayLines("// bg-gray-200 was here\n * text-gray-500")).toEqual([]);
    const under = (blank: number) =>
      `// theme-audit-ok: fixture\n${"\n".repeat(blank)}<i className="bg-gray-100" />`;
    expect(grayLines(under(2))).toEqual([]);
    expect(grayLines(under(3))).toEqual([5]);
  });

  it("every EXEMPT entry exists and holds a raw gray", () => {
    const root = path.resolve(__dirname, "../..");
    const stale = [...EXEMPT].flatMap((rel) => {
      const abs = path.join(root, rel);
      const why = staleExemption(
        fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null,
      );
      return why === null ? [] : [`${rel}: ${why}`];
    });
    expect(stale).toEqual([]);
  });

  it("a stale EXEMPT entry fails: a gone file, or one with no raw gray", () => {
    expect(staleExemption(null)).toBe("gone");
    expect(staleExemption('<div className="bg-surface-elevated" />')).toBe(
      "no raw gray",
    );
    expect(staleExemption('<div className="bg-gray-200" />')).toBeNull();
  });
});
