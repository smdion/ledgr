/**
 * scripts/row-count-changes.awk, test-migration.sh's row-count check: it
 * prints each table whose count changed where no pending tag allows it, a
 * table gone that no pending tag drops, and a declared drop whose table is
 * still there.
 */
import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";

const AWK = path.resolve(__dirname, "../../scripts/row-count-changes.awk");

describe("row-count-changes.awk", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  /** The lines it prints for the allowed lines and the counts before and after. */
  function changes(allowed: string[], before: string[], after: string[]) {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-row-count-changes-"));
    const files = { allowed, before, after };
    for (const [name, lines] of Object.entries(files))
      fs.writeFileSync(path.join(dir, name), lines.join("\n"));
    const r = spawnSync(
      "awk",
      [
        "-F|",
        "-v",
        "refs= tax_brackets ",
        "-f",
        AWK,
        ...Object.keys(files).map((name) => path.join(dir!, name)),
      ],
      { encoding: "utf8" },
    );
    expect(r.status).toBe(0);
    return r.stdout.split("\n").filter(Boolean).sort();
  }

  it("passes an unchanged count, an allowed growth or shrink, and a reference table that grows", () => {
    expect(
      changes(
        ["a|grows", "b|shrinks"],
        ["a|1", "b|5", "c|3", "tax_brackets|10"],
        ["a|4", "b|2", "c|3", "tax_brackets|12"],
      ),
    ).toEqual([]);
  });

  it("names a change no pending tag allows", () => {
    expect(changes(["a|grows"], ["a|5", "b|5"], ["a|4", "b|6"])).toEqual([
      "a: 5 → 4",
      "b: 5 → 6",
    ]);
  });

  it("names a table gone that no pending tag drops", () => {
    expect(changes(["a|shrinks"], ["a|5", "b|2"], ["b|2"])).toEqual([
      "a: 5 → table gone",
    ]);
  });

  it("passes a table gone that a pending tag drops", () => {
    expect(changes(["a|dropped"], ["a|5", "b|2"], ["b|2"])).toEqual([]);
  });

  it("names a declared drop whose table is still there", () => {
    expect(changes(["a|dropped"], ["a|5"], ["a|5"])).toEqual([
      "a: 5, declared dropped by a pending tag, still there",
    ]);
  });
});
