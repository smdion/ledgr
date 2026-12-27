/**
 * scripts/check-rerecord-count.ts holds a figure commit to the count it
 * states: what scripts/baseline-diff.ts measures against the parent, over
 * the four recorded folders. Real commits in a throwaway repo.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkRange,
  countProblems,
  statedCounts,
} from "../../scripts/check-rerecord-count";
import { measure, measureFiles } from "../../scripts/baseline-diff";
import { initGitRepo } from "../helpers/git-repo";

const RERECORD = "Baseline-rerecord: tests/baseline/** —";
/** A figure commit's message: its count line, if any, and its item. */
const message = (item: string, figures?: number) =>
  [
    "fix(x): a figure",
    "",
    figures === undefined
      ? "Because."
      : `${figures} figure(s) moved in 1 baseline file(s) since HEAD.`,
    "",
    `${RERECORD} ${item}`,
  ].join("\n");

describe("statedCounts", () => {
  it("reads every count line, with or without words around it", () => {
    expect(
      statedCounts(
        "Measured: 3 figure(s) moved in 2 baseline file(s) since 1de64f18c.\n" +
          "0 figure(s) moved in 0 baseline file(s) since HEAD.",
      ),
    ).toEqual([3, 0]);
    expect(statedCounts("no count here")).toEqual([]);
  });
});

describe("countProblems", () => {
  const moved = (n: number) =>
    measureFiles(["tests/baseline/__baseline__/h1/p.json"], () => [
      JSON.stringify(Array.from({ length: n }, () => 1)),
      JSON.stringify(Array.from({ length: n }, () => 2)),
    ]);

  it("passes a count that matches what moved", () => {
    expect(countProblems(message("Q1, owner-signed", 2), moved(2))).toEqual([]);
  });

  it("fails a count line that understates what moved", () => {
    expect(countProblems(message("Q1, owner-signed", 1), moved(2))).toEqual([
      "its count line says 1 figure(s), but the commit moves 2 (2 figure(s) moved in 1 baseline file(s) since its parent.)",
    ]);
  });

  it("fails `none` when a figure moved, and passes it when none did", () => {
    expect(countProblems(message("none, wording only"), moved(1))).toEqual([
      "Baseline-rerecord: says none, but the commit moves 1 figure(s) in 1 baseline file(s)",
    ]);
    expect(countProblems(message("none, wording only"), moved(0))).toEqual([]);
  });

  it("leaves a commit with no re-record trailer to the other checks", () => {
    expect(countProblems("fix(x): a figure\n\nBecause.", moved(3))).toEqual([]);
  });
});

describe("checkRange", () => {
  let dir: string;
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  /** Each commit is committed a minute after the last. */
  let clock = 1_800_000_000;
  const commit = (msg: string, how: string[] = ["-m", msg]) => {
    const at = (clock += 60);
    git("add", "-A");
    execFileSync("git", ["commit", "-q", ...how], {
      cwd: dir,
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: `${at} +0000`,
        GIT_COMMITTER_DATE: `${at} +0000`,
      },
    });
    return git("rev-parse", "HEAD").trim();
  };
  const SCREEN = "tests/baseline/__screens__/h1/budget.txt";
  let base: string;

  beforeAll(() => {
    dir = initGitRepo("ledgr-rerecord-count-");
    write("tests/baseline/__sync__/finalize/h1.json", '{"total":100}');
    write(SCREEN, "Take-Home Pay\n$4,635.16\n");
    base = commit("chore: base");
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("checks __sync__ and __screens__ figures against each commit's count", () => {
    git("checkout", "-q", "-B", "figures", base);
    write("tests/baseline/__sync__/finalize/h1.json", '{"total":120}');
    write(SCREEN, "Take-Home Pay\n$4,700.00\n");
    const wrong = commit(message("Q1, owner-signed", 1));
    write(SCREEN, "Take-home pay\n$4,700.00\n");
    commit(message("none, wording only"));
    expect(checkRange(git, `${base}..HEAD`)).toEqual([
      `${wrong.slice(0, 12)}: its count line says 1 figure(s), but the commit moves 2 (2 figure(s) moved in 2 baseline file(s) since its parent.)`,
    ]);
  });

  it("checks a later commit's Rerecord-count: in place of the commit's own", () => {
    git("checkout", "-q", "-B", "corrected", base);
    write(SCREEN, "Take-Home Pay\n$4,700.00\n");
    const first = commit(message("none, new rows only"));
    write(SCREEN, "Take-Home Pay\n$4,800.00\n");
    const second = commit(message("none, new rows only"));
    const correct = (line: string) => {
      git("checkout", "-q", "-B", "correcting", second);
      write("notes.txt", line);
      commit(`docs: a count\n\nBecause.\n\nRerecord-count: ${line}`);
      return checkRange(git, `${base}..HEAD`, (note) => notes.push(note));
    };
    const notes: string[] = [];
    const saysNone = (sha: string) =>
      `${sha.slice(0, 12)}: Baseline-rerecord: says none, but the commit moves 1 figure(s) in 1 baseline file(s)`;

    // Only the named commit is corrected.
    expect(correct(`${first} 1 figure(s), a changed amount`)).toEqual([
      saysNone(second),
    ]);
    const passed = `${first.slice(0, 12)}: moves 1 figure(s), as a later Rerecord-count: says`;
    expect(notes).toEqual([passed]);
    // A false count fails.
    expect(correct(`${first} 2 figure(s), a changed amount`)).toEqual([
      `${first.slice(0, 12)}: a later Rerecord-count: says 2 figure(s), but the commit moves 1 (1 figure(s) moved in 1 baseline file(s) since its parent.)`,
      saysNone(second),
    ]);
    // A short sha, or a line with no reason, corrects nothing.
    for (const line of [
      `${first.slice(0, 12)} 1 figure(s), a changed amount`,
      `${first} 1 figure(s)`,
    ])
      expect(correct(line)).toEqual([saysNone(first), saysNone(second)]);
    expect(notes).toEqual([passed]);
  });

  it("reads a renamed file as one removed and one added", () => {
    git("checkout", "-q", "-B", "rename", base);
    const renamed = "tests/baseline/__screens__/h1/spending.txt";
    fs.renameSync(path.join(dir, SCREEN), path.join(dir, renamed));
    const sha = commit(message("none, a renamed screen"));
    const m = measure(git, `${sha}^`, sha);
    expect([m.removed, m.added, m.changes]).toEqual([[SCREEN], [renamed], []]);
  });

  it("starts with the commit that adds the check", () => {
    git("checkout", "-q", "-B", "start", base);
    write(SCREEN, "Take-Home Pay\n$1.00\n");
    commit(message("none, before the check existed"));
    write("scripts/check-rerecord-count.ts", "// the check\n");
    commit("build(ci): the check");
    write(SCREEN, "Take-Home Pay\n$2.00\n");
    const after = commit(message("none, after it"));
    expect(checkRange(git, `${base}..HEAD`)).toEqual([
      `${after.slice(0, 12)}: Baseline-rerecord: says none, but the commit moves 1 figure(s) in 1 baseline file(s)`,
    ]);
  });

  it("leaves work committed before the check landed, merged after it", () => {
    git("checkout", "-q", "-B", "queued", base);
    write(SCREEN, "Take-Home Pay\n$3.00\n");
    commit(message("none, queued before the check"));
    git("checkout", "-q", "-B", "landed", base);
    write("scripts/check-rerecord-count.ts", "// the check\n");
    commit("build(ci): the check");
    git("merge", "-q", "--no-ff", "--no-edit", "queued");
    expect(checkRange(git, `${base}..HEAD`)).toEqual([]);
  });

  it("leaves queued work replayed with `commit -C` after the check landed", () => {
    git("checkout", "-q", "-B", "queued-replay", base);
    write(SCREEN, "Take-Home Pay\n$4.00\n");
    const queued = commit(message("none, queued before the check"));
    git("checkout", "-q", "-B", "replayed", base);
    write("scripts/check-rerecord-count.ts", "// the check\n");
    commit("build(ci): the check");
    write(SCREEN, "Take-Home Pay\n$4.00\n");
    // -C keeps the queued commit's author date; its committer date is new.
    const replayed = commit("", ["-C", queued]);
    const [authored, committed] = git("log", "-1", "--format=%at %ct", replayed)
      .trim()
      .split(" ")
      .map(Number);
    expect(authored).toBeLessThan(committed!);
    expect(checkRange(git, `${base}..HEAD`)).toEqual([]);
  });
});
