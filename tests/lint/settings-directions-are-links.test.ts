/**
 * Directions to another page ("Settings → Integrations", "Portfolio → …")
 * are links (SettingsLink / PortfolioAccountsLink), never plain text that
 * goes stale. Scans .tsx outside comments; the link components and the
 * shared section list build the label themselves and are exempt.
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";

const SRC_ROOT = path.resolve(__dirname, "../../src");
const DIRECTION = /\b(Settings|Portfolio) (→|&gt;)/;
const EXEMPT = new Set([
  "components/ui/settings-link.tsx",
  "components/portfolio/portfolio-accounts-link.tsx",
]);

function* walk(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(full);
    else if (e.name.endsWith(".tsx")) yield full;
  }
}

function isComment(line: string): boolean {
  const t = line.trim();
  return (
    t.startsWith("//") ||
    t.startsWith("*") ||
    t.startsWith("/*") ||
    t.startsWith("{/*")
  );
}

/** The 1-based lines of `text` with a plain-text direction. Text inside a
 *  NavLink/Link on the same line is already a link. */
function plainDirections(text: string): number[] {
  const found: number[] = [];
  text.split("\n").forEach((line, i) => {
    if (isComment(line) || !DIRECTION.test(line)) return;
    if (/<(Nav)?Link\b[^>]*>[^<]*(Settings|Portfolio) (→|&gt;)/.test(line))
      return;
    found.push(i + 1);
  });
  return found;
}

describe("page directions are links", () => {
  it("no plain-text 'Settings →' / 'Portfolio →' in UI", () => {
    const offenders: string[] = [];
    for (const file of walk(SRC_ROOT)) {
      const rel = path.relative(SRC_ROOT, file);
      if (EXEMPT.has(rel)) continue;
      const text = fs.readFileSync(file, "utf8");
      const lines = text.split("\n");
      for (const n of plainDirections(text)) {
        offenders.push(`${rel}:${n}: ${lines[n - 1]!.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the finder flags a planted plain direction and passes links and comments", () => {
    expect(plainDirections("<p>Open Settings → Integrations.</p>")).toEqual([
      1,
    ]);
    expect(plainDirections("<p>Portfolio &gt; Accounts</p>")).toEqual([1]);
    expect(
      plainDirections('<Link href="/settings">Settings → Integrations</Link>'),
    ).toEqual([]);
    expect(plainDirections("// Settings → Integrations")).toEqual([]);
  });
});
