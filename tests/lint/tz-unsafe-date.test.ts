/**
 * The ESLint rule `local/no-tz-unsafe-date-string` (eslint.config.mjs): it
 * reports each way of reading a calendar day through UTC, and stays quiet on
 * the helpers and in date.ts, which documents the pattern.
 */
import { ESLint } from "eslint";
import path from "node:path";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: path.resolve(__dirname, "../..") });

/** The lines of `code` the rule reports, linted as the file `filePath`. */
async function reported(code: string[], filePath: string): Promise<number[]> {
  const [result] = await eslint.lintText(`${code.join("\n")}\n`, { filePath });
  return result!.messages
    .filter((m) => m.ruleId === "local/no-tz-unsafe-date-string")
    .map((m) => m.line);
}

const UNSAFE = [
  "export const a = (d: Date) => d.toISOString().slice(0, 10);",
  "export const b = (d: Date) => d.toISOString().substring(0, 7);",
  'export const c = (d: Date) => d.toISOString().split("T")[0];',
  'export const e = () => new Date("2026-01-01");',
];
const SAFE = [
  "export const f = (d: Date) => d.toISOString();",
  'export const g = () => new Date("2026-01-01T12:00:00Z");',
  "export const h = (s: string) => s.slice(0, 10);",
];

describe("local/no-tz-unsafe-date-string", () => {
  it("reports each UTC reading of a calendar day, and nothing safe", async () => {
    expect(
      await reported([...UNSAFE, ...SAFE], "src/lib/pure/demo/part.ts"),
    ).toEqual([1, 2, 3, 4]);
  }, 30_000);

  it("is off in date.ts", async () => {
    expect(await reported(UNSAFE, "src/lib/utils/date.ts")).toEqual([]);
  }, 30_000);
});
