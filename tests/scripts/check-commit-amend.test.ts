/**
 * `git commit --amend` runs the commit-msg hook with HEAD still the commit
 * being amended, so check-commit measures the staged tree against HEAD's
 * parent: the amended commit's own diff.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { amends, gitAbove } from "../../scripts/check-commit";
import { initGitRepo } from "../helpers/git-repo";

const REPO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const TSX = path.join(REPO, "node_modules/.bin/tsx");
const SCRIPT = path.join(REPO, "scripts/check-commit.ts");

const FIGURES = "tests/baseline/__baseline__/h1/taxes.json";
const FIX = "fix(tax): the total adds two\n\nThe total was one short.\n";
const SIGNED = `${FIX}\nFigure-change: one filer: $1 → $2, the missing dollar\n`;

describe("check-commit on an amend, through the commit-msg hook", () => {
  let dir: string;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: "pipe" });
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  const commit = (message: string, ...flags: string[]) => {
    write("msg.txt", message);
    git("commit", "-q", ...flags, "-F", "msg.txt");
  };

  beforeEach(() => {
    dir = initGitRepo("ledgr-check-amend-");
    write(
      "hooks/commit-msg",
      `#!/bin/sh\nexec "${TSX}" "${SCRIPT}" --strict --message-file "$1"\n`,
    );
    fs.chmodSync(path.join(dir, "hooks/commit-msg"), 0o755);
    write(".gitignore", "msg.txt\nhooks/\n");
    write(FIGURES, '{ "total": 1 }\n');
    git("add", "-A");
    commit("chore: start\n\nA recorded figure to move.");
    git("config", "core.hooksPath", path.join(dir, "hooks"));
    write(FIGURES, '{ "total": 2 }\n');
    git("add", "-A");
  }, 60_000);
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("refuses a moved figure with no line, and takes one with it", () => {
    expect(() => commit(FIX)).toThrow(/changes recorded figures/);
    expect(() => commit(SIGNED)).not.toThrow();
  }, 60_000);

  it("still asks for the line when an amend drops it", () => {
    commit(SIGNED);
    expect(() => commit(FIX, "--amend")).toThrow(/changes recorded figures/);
    expect(() => commit(`${SIGNED}Reviewed: yes\n`, "--amend")).not.toThrow();
  }, 60_000);

  it("measures against HEAD's parent when run by hand with --amend", () => {
    commit(SIGNED);
    write("msg.txt", FIX);
    const run = (...flags: string[]) =>
      execFileSync(
        TSX,
        [SCRIPT, "--strict", "--message-file", "msg.txt", ...flags],
        { cwd: dir, stdio: "pipe" },
      );
    expect(() => run()).not.toThrow();
    expect(() => run("--amend")).toThrow(/changes recorded figures/);
  }, 60_000);

  it("lets a commit through that only warns", () => {
    git("restore", "--staged", "--worktree", FIGURES);
    write("src/lib/c.ts", "export const three = 3;\n");
    git("add", "-A");
    expect(() => commit("a third value")).not.toThrow();
  }, 60_000);
});

describe("amends", () => {
  it("reads --amend and its unambiguous prefixes, the last flag winning", () => {
    expect(amends(["git", "commit", "--amend", "-F", "m"])).toBe(true);
    expect(amends(["git", "ci", "--am", "--no-edit"])).toBe(true);
    expect(amends(["git", "commit", "--amend", "--no-amend"])).toBe(false);
    expect(amends(["git", "commit", "-m", "x"])).toBe(false);
    expect(amends(["git", "commit", "--", "--amend"])).toBe(false);
  });
});

describe("gitAbove", () => {
  const table: Record<number, { parent: number; args: string[] }> = {
    40: { parent: 30, args: ["node", "check-commit.ts"] },
    30: { parent: 20, args: ["sh", "-e", ".husky/commit-msg"] },
    20: { parent: 10, args: ["/usr/bin/git", "commit", "--amend"] },
    10: { parent: 1, args: ["bash"] },
  };
  const read = (pid: number) => table[pid];

  it("finds the nearest git process up the tree", () => {
    expect(gitAbove(40, read)).toEqual(["/usr/bin/git", "commit", "--amend"]);
  });

  it("finds none outside a git command or without a process table", () => {
    expect(gitAbove(10, read)).toBeUndefined();
    expect(gitAbove(40, () => undefined)).toBeUndefined();
  });
});
