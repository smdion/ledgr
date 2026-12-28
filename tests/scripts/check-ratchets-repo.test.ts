/**
 * checkRatchets on a real git repository: splits, raises and their lines,
 * renames, changed baselines, reverts and merges.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkRatchets } from "../../scripts/check-ratchets";
import { initGitRepo } from "../helpers/git-repo";
import { lines } from "./check-ratchets-helpers";

const COUNTS = "eslint-suppressions.json";
const RULE = "ratchet/no-clock-read";

describe("checkRatchets in a repository", () => {
  let dir: string;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  const commit = (message: string) => {
    git("add", "-A");
    git("commit", "-q", "-m", message);
    return git("rev-parse", "HEAD");
  };
  const counts = (files: Record<string, number>, indent = 0) =>
    JSON.stringify(
      Object.fromEntries(
        Object.entries(files).map(([f, count]) => [f, { [RULE]: { count } }]),
      ),
      null,
      indent,
    );
  const raise = (n: number) =>
    `Ratchet-raise: ${COUNTS} — src/r.ts ${RULE} +${n}, the maintainer's OK`;
  const sha = () => git("rev-parse", "--short=8", "HEAD");
  let base: string;

  beforeAll(() => {
    dir = initGitRepo("ledgr-ratchets-");
    write("src/r.ts", [...lines("a", 300), ...lines("b", 300)].join("\n"));
    write(COUNTS, counts({ "src/r.ts": 6 }));
    write("tests/baseline/__baseline__/h1/p.json", "{}");
    write("tests/baseline/__baseline__/h1/q.json", "{}");
    base = commit("chore: base");
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("passes a split within the old counts, and a new or deleted baseline file", () => {
    git("checkout", "-q", "-B", "split", base);
    fs.rmSync(path.join(dir, "src/r.ts"));
    write("src/r/a.ts", lines("a", 300).join("\n"));
    write("src/r/b.ts", lines("b", 300).join("\n"));
    write(COUNTS, counts({ "src/r/a.ts": 2, "src/r/b.ts": 4 }));
    fs.rmSync(path.join(dir, "tests/baseline/__baseline__/h1/q.json"));
    write("tests/baseline/__baseline__/h2/new.json", "{}");
    commit("refactor: split r");
    expect(checkRatchets(base, "HEAD", dir)).toEqual({
      failures: [],
      excused: [],
    });
  });

  it("fails a raise and a changed baseline until each carries its line", () => {
    git("checkout", "-q", "-B", "raise", base);
    write(COUNTS, counts({ "src/r.ts": 7 }));
    write("tests/baseline/__baseline__/h1/p.json", '{"a":1}');
    commit("chore: raise\n\nBecause.");
    const { failures } = checkRatchets(base, "HEAD", dir);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toMatch(
      /no-clock-read in src\/r\.ts: 7, 6 at the base \(\+1\): no Ratchet-raise trailer in this commit names the entry/,
    );
    expect(failures[1]).toMatch(
      /__baseline__\/h1\/p\.json: the behaviour baseline changed/,
    );

    git(
      "commit",
      "-q",
      "--amend",
      "-m",
      `fix: raise\n\nBecause.\n\n${raise(1)}\nFigure-change: one filer: $1 → $2, the cause`,
    );
    expect(checkRatchets(base, "HEAD", dir)).toEqual({
      failures: [],
      excused: [
        `${sha()} ${COUNTS}: ${RULE} in src/r.ts: 7, 6 at the base (+1), by "${raise(1)}"`,
      ],
    });
  });

  it("fails a rise whose line is in another commit", () => {
    git("checkout", "-q", "-B", "elsewhere", base);
    write(COUNTS, counts({ "src/r.ts": 7 }));
    commit("chore: grow r\n\nBecause.");
    const raised = sha();
    // The second commit changes the counts file too (formatting only).
    write(COUNTS, counts({ "src/r.ts": 7 }, 2));
    commit(`chore: other\n\nBecause.\n\n${raise(1)}`);
    const { failures, excused } = checkRatchets(base, "HEAD", dir);
    expect(excused).toEqual([]);
    expect(failures).toEqual([
      expect.stringMatching(new RegExp(`^${raised} .*names the entry`)),
    ]);
  });

  it("reports a malformed line", () => {
    git("checkout", "-q", "-B", "malformed", base);
    write("src/other.ts", "export const x = 1;");
    commit(`chore: x\n\nBecause.\n\nRatchet-raise: ${COUNTS}`);
    expect(checkRatchets(base, "HEAD", dir).failures).toEqual([
      expect.stringContaining("write Ratchet-raise: <file> — <entry> +<N>"),
    ]);
  });

  it("hands a renamed file's count to its new path", () => {
    git("checkout", "-q", "-B", "rename", base);
    git("mv", "src/r.ts", "src/q.ts");
    write(COUNTS, counts({ "src/q.ts": 6 }));
    commit("refactor: r becomes q");
    expect(checkRatchets(base, "HEAD", dir)).toEqual({
      failures: [],
      excused: [],
    });
  });

  it("passes a revert back to the count before the reverted commit", () => {
    git("checkout", "-q", "-B", "revert", base);
    write(COUNTS, counts({ "src/r.ts": 5 }));
    commit("chore: one fewer\n\nBecause.");
    git("revert", "--no-edit", "HEAD");
    expect(checkRatchets(base, "HEAD", dir)).toMatchObject({
      failures: [],
      excused: [expect.stringMatching(/\(\+1\), by the revert of [0-9a-f]{8}/)],
    });
  });

  it("checks a merge only for what it raises itself", () => {
    git("checkout", "-q", "-B", "side", base);
    write(COUNTS, counts({ "src/r.ts": 7 }));
    commit(`chore: grow r\n\nBecause.\n\n${raise(1)}`);
    git("checkout", "-q", "-B", "trunk", base);
    write("src/other.ts", "export const x = 1;");
    commit("chore: other\n\nBecause.");
    git("merge", "-q", "--no-ff", "--no-edit", "side");
    expect(checkRatchets(base, "HEAD", dir)).toMatchObject({
      failures: [],
      excused: [expect.stringContaining("(+1)")],
    });
    git("reset", "-q", "--hard", "HEAD^");
    git("merge", "-q", "--no-ff", "--no-commit", "side");
    write(COUNTS, counts({ "src/r.ts": 8 }));
    git("add", "-A");
    git("commit", "-q", "--no-edit");
    expect(checkRatchets(base, "HEAD", dir).failures).toEqual([
      expect.stringMatching(/^[0-9a-f]{8} .* in src\/r\.ts: 8, .*\(\+1\)/),
    ]);
  });
});
