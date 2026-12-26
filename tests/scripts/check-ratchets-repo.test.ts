/**
 * checkRatchets on a real git repository: splits, raises and their trailers,
 * renames, moves into a recorded file, reverts and merges.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkRatchets } from "../../scripts/check-ratchets";
import { initGitRepo } from "../helpers/git-repo";
import { lines } from "./check-ratchets-helpers";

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
  const size = (files: Record<string, number>) =>
    JSON.stringify({ files, functions: {} });
  let base: string;

  beforeAll(() => {
    dir = initGitRepo("ledgr-ratchets-");
    write("src/r.ts", [...lines("a", 300), ...lines("b", 300)].join("\n"));
    write("size-baseline.json", size({ "src/r.ts": 600 }));
    write("tests/baseline/__baseline__/h1/p.json", "{}");
    write("tests/baseline/__baseline__/h1/q.json", "{}");
    base = commit("chore: base");
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("passes a split recorded within the old entry and a deleted baseline file", () => {
    git("checkout", "-q", "-B", "split", base);
    fs.rmSync(path.join(dir, "src/r.ts"));
    write("src/r/a.ts", lines("a", 300).join("\n"));
    write("src/r/b.ts", lines("b", 300).join("\n"));
    write("size-baseline.json", size({ "src/r/a.ts": 300, "src/r/b.ts": 300 }));
    fs.rmSync(path.join(dir, "tests/baseline/__baseline__/h1/q.json"));
    commit("refactor: split r\n\nMechanical: split");
    expect(checkRatchets(base, "HEAD", dir)).toEqual({
      failures: [],
      excused: [],
    });
  });

  it("fails a raise and a changed baseline file until each carries its trailer", () => {
    git("checkout", "-q", "-B", "raise", base);
    write("size-baseline.json", size({ "src/r.ts": 601 }));
    write("tests/baseline/__baseline__/h1/p.json", '{"a":1}');
    commit("chore: raise\n\nBecause.");
    const { failures } = checkRatchets(base, "HEAD", dir);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toMatch(
      /size-baseline\.json: files src\/r\.ts: 601 .* \(\+1\): no Ratchet-raise trailer in this commit names the entry/,
    );
    expect(failures[1]).toMatch(
      /__baseline__\/h1\/p\.json: behavior baseline changed/,
    );

    git(
      "commit",
      "-q",
      "--amend",
      "-m",
      "chore: raise\n\nBecause.\n\nRatchet-raise: size-baseline.json — src/r.ts +1, owner OK\nBaseline-rerecord: __baseline__/h1/* — owner-signed",
    );
    const report = checkRatchets(base, "HEAD", dir);
    expect(report.failures).toEqual([]);
    expect(report.excused).toHaveLength(1);
  });
  it("passes a proven rename's re-wrap rise and fails one check-commit doesn't prove (owner Q2)", () => {
    const renamed = (label: string) =>
      [
        `const a0 = computeTheValue(\n  0,\n);`,
        ...lines("a", 300).slice(1),
        ...lines("b", 300),
      ]
        .join("\n")
        .replaceAll("compute(", "computeTheValue(")
        .replace("const b0", `const ${label}`);
    const message = (body: string) =>
      `refactor: compute is computeTheValue\n\n${body}\n\nMechanical: rename\nRename: compute → computeTheValue\nRatchet-raise: size-baseline.json — src/r.ts +2, the re-wrap of the longer name`;
    git("checkout", "-q", "-B", "proven-rename", base);
    write("src/r.ts", renamed("b0"));
    write("size-baseline.json", size({ "src/r.ts": 602 }));
    commit(message("A longer name."));
    const report = checkRatchets(base, "HEAD", dir);
    expect(report.failures).toEqual([]);
    expect(report.excused).toHaveLength(1);

    git("checkout", "-q", "-B", "unproven-rename", base);
    write("src/r.ts", renamed("bZero"));
    write("size-baseline.json", size({ "src/r.ts": 602 }));
    commit(message("A longer name, and another."));
    expect(checkRatchets(base, "HEAD", dir).failures).toEqual([
      expect.stringMatching(
        /files src\/r\.ts: 602 .*rose \+2 in a Rename: commit check-commit doesn't prove \(src\/r\.ts:303: b0 → bZero is not in the Rename: list\)/,
      ),
    ]);
  });
  it("moves an unrowed export's register entry with a proven rename (owner Q2)", () => {
    const register = (names: string[]) =>
      JSON.stringify({
        risk: {},
        highRiskWithoutIndependentTest: [],
        exportsWithoutRow: names,
      });
    git("checkout", "-q", "-B", "register-rename", base);
    write("src/lib/pure/a.ts", "export const calc = 1;\n");
    write(
      "scripts/calculation-register-baseline.json",
      register(["src/lib/pure/a.ts:calc"]),
    );
    const before = commit("chore: an export with no row");
    write("src/lib/pure/a.ts", "export const calculate = 1;\n");
    write(
      "scripts/calculation-register-baseline.json",
      register(["src/lib/pure/a.ts:calculate"]),
    );
    commit(
      "refactor: calc is calculate\n\nA full name.\n\nMechanical: rename\nRename: calc → calculate",
    );
    const report = checkRatchets(before, "HEAD", dir);
    expect(report.failures).toEqual([]);
    expect(report.excused).toEqual([
      expect.stringContaining(
        "src/lib/pure/a.ts:calculate: added to exportsWithoutRow, by the proven",
      ),
    ]);

    git("checkout", "-q", "-B", "register-unrenamed", before);
    write(
      "src/lib/pure/a.ts",
      "export const calc = 1;\nexport const calculate = 2;\n",
    );
    write(
      "scripts/calculation-register-baseline.json",
      register(["src/lib/pure/a.ts:calculate"]),
    );
    commit(
      "refactor: calc is calculate\n\nA full name.\n\nMechanical: rename\nRename: calc → calculate",
    );
    expect(checkRatchets(before, "HEAD", dir).failures).toEqual([
      expect.stringMatching(
        /a\.ts:calculate: added to exportsWithoutRow: a Rename: commit check-commit doesn't prove/,
      ),
    ]);
  });
  const sha = () => git("rev-parse", "--short=8", "HEAD");
  const rBody = (aCount: number, bFrom = 0) =>
    [...lines("a", aCount), ...lines("b", 300).slice(bFrom)].join("\n");

  it("fails a rise whose trailer is in another commit", () => {
    git("checkout", "-q", "-B", "elsewhere", base);
    write("src/r.ts", rBody(301));
    write("size-baseline.json", size({ "src/r.ts": 601 }));
    commit("chore: grow r\n\nBecause.");
    const raised = sha();
    // The second commit changes size-baseline.json too (formatting only).
    write(
      "size-baseline.json",
      JSON.stringify({ files: { "src/r.ts": 601 }, functions: {} }, null, 2),
    );
    commit(
      "chore: other\n\nBecause.\n\nRatchet-raise: size-baseline.json — src/r.ts +1, owner OK",
    );
    const { failures, excused } = checkRatchets(base, "HEAD", dir);
    expect(excused).toEqual([]);
    expect(failures).toEqual([
      expect.stringMatching(
        new RegExp(
          `^${raised} size-baseline\\.json: files src/r\\.ts: 601 .*names the entry`,
        ),
      ),
    ]);
  });

  it("hands a renamed file's entry to its new path", () => {
    git("checkout", "-q", "-B", "rename", base);
    git("mv", "src/r.ts", "src/q.ts");
    write("size-baseline.json", size({ "src/q.ts": 600 }));
    commit("refactor: r becomes q\n\nMechanical: rename");
    expect(checkRatchets(base, "HEAD", dir)).toEqual({
      failures: [],
      excused: [],
    });
  });

  it("lists every excused rise with its commit, entry, +N and trailer", () => {
    git("checkout", "-q", "-B", "listed", base);
    write("src/r.ts", rBody(301));
    write(
      "size-baseline.json",
      JSON.stringify({
        files: { "src/r.ts": 601 },
        functions: { "src/r.ts": { longFn: 160 } },
      }),
    );
    const trailer =
      "Ratchet-raise: size-baseline.json — src/r.ts +1; src/r.ts longFn +160, owner OK";
    commit(`chore: grow r\n\nBecause.\n\n${trailer}`);
    const { failures, excused } = checkRatchets(base, "HEAD", dir);
    expect(failures).toEqual([]);
    expect(excused).toEqual([
      `${sha()} size-baseline.json: files src/r.ts: 601 recorded lines, 600 at the base (+1), by "${trailer}"`,
      `${sha()} size-baseline.json: functions in src/r.ts: 160 recorded lines (longest 160), 0 (longest 0) at the base (+160), by "${trailer}"`,
    ]);
  });

  it("holds a Mechanical: move into a recorded file to the import lines it adds", () => {
    git("checkout", "-q", "-B", "joined", base);
    write("src/t.ts", lines("t", 450).join("\n"));
    write("size-baseline.json", size({ "src/r.ts": 600, "src/t.ts": 450 }));
    const start = commit("chore: t");
    const imports = [`import { a } from "./a";`, `import { b } from "./b";`];
    write("src/r.ts", rBody(300, 50));
    write(
      "src/t.ts",
      [...imports, ...lines("t", 450), ...lines("b", 50)].join("\n"),
    );
    write("size-baseline.json", size({ "src/r.ts": 550, "src/t.ts": 502 }));
    commit(
      "refactor: b moves to t\n\nMechanical: move\nRatchet-raise: size-baseline.json — src/t.ts +2, its two import lines",
    );
    expect(checkRatchets(start, "HEAD", dir)).toMatchObject({
      failures: [],
      excused: [expect.stringContaining("src/r.ts, src/t.ts")],
    });

    write(
      "src/t.ts",
      [
        ...imports,
        ...lines("t", 450),
        ...lines("b", 50),
        "const extra = 1;",
      ].join("\n"),
    );
    write("size-baseline.json", size({ "src/r.ts": 550, "src/t.ts": 503 }));
    git("add", "-A");
    git(
      "commit",
      "-q",
      "--amend",
      "-m",
      "refactor: b moves to t\n\nMechanical: move\nRatchet-raise: size-baseline.json — src/t.ts +3, why",
    );
    expect(checkRatchets(start, "HEAD", dir).failures).toEqual([
      expect.stringContaining(
        "rose +3 in a Mechanical: commit, which adds 2 import lines across src/r.ts, src/t.ts",
      ),
    ]);
  });

  it("passes a revert back to the entry's value before the reverted commit", () => {
    git("checkout", "-q", "-B", "revert", base);
    write("src/r.ts", rBody(299));
    write("size-baseline.json", size({ "src/r.ts": 599 }));
    commit("chore: shrink r\n\nBecause.");
    git("revert", "--no-edit", "HEAD");
    expect(checkRatchets(base, "HEAD", dir)).toMatchObject({
      failures: [],
      excused: [expect.stringMatching(/\(\+1\), by the revert of [0-9a-f]{8}/)],
    });
  });

  it("checks a merge only for what it raises itself", () => {
    git("checkout", "-q", "-B", "side", base);
    write("src/r.ts", rBody(301));
    write("size-baseline.json", size({ "src/r.ts": 601 }));
    commit(
      "chore: grow r\n\nBecause.\n\nRatchet-raise: size-baseline.json — src/r.ts +1, owner OK",
    );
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
    write("size-baseline.json", size({ "src/r.ts": 602 }));
    git("add", "-A");
    git("commit", "-q", "--no-edit");
    expect(checkRatchets(base, "HEAD", dir).failures).toEqual([
      expect.stringMatching(
        /^[0-9a-f]{8} size-baseline\.json: files src\/r\.ts: 602 .*\(\+1\)/,
      ),
    ]);
  });
});
