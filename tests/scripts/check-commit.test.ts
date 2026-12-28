/** The commit lines that block, and the checks that only warn. */
import { describe, expect, it } from "vitest";
import {
  changedFigureFiles,
  checkCommit,
  droppedXfails,
} from "../../scripts/check-commit";
import {
  parseMessage,
  parseNumstat,
  trailerValues,
  type FileChange,
} from "../../scripts/commit-log";

const changed = (file: string, deleted = 1, added = 1): FileChange => ({
  file,
  added,
  deleted,
});

const message = (...lines: string[]) =>
  ["fix(tax): the senior deduction", "", "Why.", "", ...lines].join("\n");

const findings = (
  raw: string,
  files: FileChange[] = [],
  dropped: string[] = [],
) => checkCommit({ message: parseMessage(raw), files, droppedXfails: dropped });
const errors = (...args: Parameters<typeof findings>) =>
  findings(...args)
    .filter((f) => f.blocks)
    .map((f) => f.rule);
const warnings = (...args: Parameters<typeof findings>) =>
  findings(...args)
    .filter((f) => !f.blocks)
    .map((f) => f.rule);

const BASELINE = [changed("tests/baseline/__baseline__/el-h1/taxes.json")];
const FIGURE =
  "Figure-change: a couple of 67: federal tax $5,020 → $4,054, the Taxes page applies the senior deduction";

describe("changedFigureFiles", () => {
  it("reads the baselines, snapshots, answer key and expected rows that lose or change lines", () => {
    const recorded = [
      "tests/baseline/__baseline__/el-h1/paycheck.json",
      "tests/baseline/__sync__/actual.json",
      "tests/baseline/__text__/e2e-b.json",
      "tests/baseline/__screens__/e2e-b/networth.txt",
      "tests/pure/engine/__snapshots__/engine-snapshot.test.ts.snap",
      "tests/pure/simulation/__snapshots__/monte-carlo-integration.test.ts.snap",
      "tests/pure/tax/answer-key-tax.test.ts",
      "tests/routers/answer-key-paycheck.test.ts",
      "tests/fixtures/answer-key.ts",
      "tests/fixtures/answer-key-household.ts",
      "tests/fixtures/extra-paycheck-materializer-rows.json",
    ];
    expect(changedFigureFiles(recorded.map((f) => changed(f)))).toEqual(
      recorded,
    );
  });

  it("leaves other tests, other fixtures and added-only files out", () => {
    expect(
      changedFigureFiles([
        changed("tests/pure/paycheck/paycheck.test.ts"),
        changed("tests/fixtures/known-schema-versions-v0.10.0.json"),
        changed("tests/baseline/screens.test.tsx"),
        changed("tests/baseline/__baseline__/el-h1/new.json", 0),
        changed("tests/pure/tax/answer-key-tax.test.ts", 0),
      ]),
    ).toEqual([]);
  });
});

describe("Figure-change", () => {
  it("blocks a changed recorded figure with no line", () => {
    expect(errors(message(), BASELINE)).toEqual(["figure-change"]);
    expect(
      errors(message(), [
        changed("tests/fixtures/extra-paycheck-materializer-rows.json"),
      ]),
    ).toEqual(["figure-change"]);
  });

  it("passes with a line in its form, or none with a reason", () => {
    expect(errors(message(FIGURE), BASELINE)).toEqual([]);
    expect(
      errors(
        message("Figure-change: none, a comment in the answer key"),
        BASELINE,
      ),
    ).toEqual([]);
  });

  it("isn't satisfied by a Baseline-rerecord line, unless it says none", () => {
    const old = (reason: string) =>
      message(`Baseline-rerecord: __baseline__/** — ${reason}`);
    expect(errors(old("TX5, the add-on"), BASELINE)).toEqual(["figure-change"]);
    expect(errors(old("none, text only"), BASELINE)).toEqual([]);
  });

  it("blocks a malformed line where a recorded figure changes, else warns", () => {
    for (const line of [
      "Figure-change: taxes moved",
      "Figure-change: none",
      "Figure-change: a couple: $1 → $2",
    ]) {
      expect(errors(message(line), BASELINE)).toEqual(["figure-form"]);
      expect(errors(message(line))).toEqual([]);
      expect(warnings(message(line))).toEqual(["figure-form"]);
    }
  });

  it("asks nothing of a commit that touches no recorded figure", () => {
    expect(errors(message(), [changed("src/lib/pure/a.ts")])).toEqual([]);
  });

  it("blocks a refactor that names a moved figure", () => {
    const refactor = (line: string) =>
      `refactor(tax): one rate table\n\nWhy.\n\n${line}`;
    expect(errors(refactor(FIGURE), BASELINE)).toEqual(["refactor-figure"]);
    expect(
      errors(refactor("Figure-change: none, a comment"), BASELINE),
    ).toEqual([]);
  });
});

describe("an expected failure that flips", () => {
  const flipped = (id: string, line: string) =>
    errors(message(line), [], [id]).includes("xfail-flip");

  it("is named in a Figure-change line", () => {
    expect(
      flipped("tax/R-S67", "Figure-change: tax/R-S67: 5,020 → 4,054, cause"),
    ).toBe(false);
    expect(
      flipped("tax/R-S67", "Figure-change: tax/R-S678: 5,020 → 4,054, cause"),
    ).toBe(true);
    expect(flipped("tax/R-S67", "")).toBe(true);
  });

  it("is named whole when its id holds a colon", () => {
    const save = "Figure-change: limits/IRA-2JOB:save: refused → saved, cause";
    const plain = "Figure-change: limits/IRA-2JOB: 7,000 → 7,500, cause";
    expect(flipped("limits/IRA-2JOB:save", save)).toBe(false);
    expect(flipped("limits/IRA-2JOB:save", plain)).toBe(true);
    expect(flipped("limits/IRA-2JOB", save)).toBe(true);
  });

  it("is named beside other ids or before a parenthesis", () => {
    expect(
      flipped("tax/L3", "Figure-change: tax/L2, tax/L3: 4,830 → 0, cause"),
    ).toBe(false);
    expect(
      flipped("tax/E6", "Figure-change: tax/E6 (one filer): 1 → 2, cause"),
    ).toBe(false);
  });
});

describe("droppedXfails", () => {
  const diff = (file: string, lines: string[]) =>
    [
      `diff --git a/${file} b/${file}`,
      `--- a/${file}`,
      `+++ b/${file}`,
      "@@ -1,9 +1,9 @@",
      ...lines,
    ].join("\n");

  it("finds the cases that stop being expected failures, by id", () => {
    expect(
      droppedXfails(
        diff("tests/pure/tax/answer-key-tax.test.ts", [
          "-  xfail({",
          '-    id: "tax/R-S67",',
          '+  it("tax/R-S67", () => {',
          "   run: () => federal(),",
          '   it.fails("sim/K12 — expected failure until v0.11 x", run);',
          '-  it.fails("sim/K13 — expected failure until v0.11 x", run);',
          '-  it.fails("a wrapper defect, not an answer-key case (v0.11 x)", run);',
        ]),
      ),
    ).toEqual(["tax/R-S67", "sim/K13"]);
  });

  it("doesn't count a case moved to another file", () => {
    expect(
      droppedXfails(
        [
          diff("tests/a.test.ts", [
            "-  xfail({",
            '-    id: "tax/L2",',
            "-  });",
          ]),
          diff("tests/b.test.ts", [
            "+  xfail({",
            '+    id: "tax/L2",',
            "+  });",
          ]),
        ].join("\n"),
      ),
    ).toEqual([]);
  });
});

describe("API and Visible", () => {
  it("pairs a breaking subject with its API: line", () => {
    const api = "API: settings.list: returns { ok, error } instead of throwing";
    expect(errors(`feat!: x\n\nWhy.\n\n${api}`)).toEqual([]);
    expect(errors(`fix(settings)!: x\n\nWhy.\n\n${api}`)).toEqual([]);
    expect(errors(`feat(settings): x\n\nWhy.\n\n${api}`)).toEqual(["api"]);
    expect(errors("feat!: x\n\nWhy.")).toEqual(["api"]);
    expect(errors("fix(settings): x\n\nWhy.")).toEqual([]);
  });

  it("asks a commit that changes a screen what the user sees", () => {
    const screen = [changed("src/components/budget/budget-item-row.tsx")];
    expect(errors(message(), screen)).toEqual(["visible"]);
    expect(errors(message("Visible: none"), screen)).toEqual([]);
    expect(errors(message(), [changed("src/app/api/chat/route.ts")])).toEqual(
      [],
    );
  });
});

describe("the checks that only warn", () => {
  it("warns on size, engine files, a missing prefix and a missing body", () => {
    expect(warnings(message(), [changed("src/lib/a.ts", 300, 301)])).toEqual([
      "size",
    ]);
    const engine = Array.from({ length: 13 }, (_, i) =>
      changed(`src/lib/pure/engine/f${i}.ts`),
    );
    expect(warnings(message(), engine)).toEqual(["engine-files"]);
    expect(warnings("The senior deduction")).toEqual(["prefix", "why"]);
    expect(errors("The senior deduction", engine)).toEqual([]);
  });

  it("leaves generated files and docs out of the size", () => {
    expect(
      warnings(message(), [
        changed("src/lib/db/sqlite/people.ts", 900, 900),
        changed("src/server/tools/generated/chat-docs.json", 900, 900),
        changed("docs/DESIGN.md", 900, 900),
      ]),
    ).toEqual([]);
  });
});

describe("commit-log", () => {
  it("reads a repeated line's every value, and leaves git's comments and links out", () => {
    const raw =
      "fix: x\n\nWhy.\nhttps: //x.test\n# Visible: no\nVisible: a\nVisible: b\n";
    expect(trailerValues(raw, "Visible")).toEqual(["a", "b"]);
    expect(parseMessage(raw)).toMatchObject({
      subject: "fix: x",
      body: "Why.\nhttps: //x.test",
    });
  });

  it("reads a numstat, a binary file as no lines", () => {
    expect(parseNumstat("3\t1\ta.ts\n-\t-\tb.png\n")).toEqual([
      { file: "a.ts", added: 3, deleted: 1 },
      { file: "b.png", added: 0, deleted: 0 },
    ]);
  });
});
