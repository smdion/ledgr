/**
 * scripts/baseline-diff.ts turns a behavior-baseline rewrite into one line
 * per moved figure; scripts/vitest-failures.ts lists a benchmark timeout
 * apart from an assertion failure. Both on invented inputs.
 */
import { describe, it, expect } from "vitest";
import {
  changedLeaves,
  changedScreenFigures,
  countLine,
  fileChanges,
  measureFiles,
  parseArgs,
  summaryLine,
} from "../../scripts/baseline-diff";
import { splitFailures, summary } from "../../scripts/vitest-failures";

describe("baseline-diff", () => {
  it("names each moved figure by household, page and name", () => {
    const before = JSON.stringify({
      "Net Worth": { "Net worth": 352000, "FI target": 1320000 },
      Portfolio: { "By account": { "Dana 401k": 260000, "Dana HSA": 22000 } },
    });
    const after = JSON.stringify({
      "Net Worth": { "Net worth": 352500, "FI target": 1320000 },
      Portfolio: { "By account": { "Dana 401k": 260000, "Dana HSA": 22500 } },
    });
    const lines = fileChanges(
      "tests/baseline/__baseline__/ws-h3.json",
      before,
      after,
    ).map(summaryLine);
    expect(lines).toEqual([
      "household ws-h3, Net Worth, Net worth: $352,000 → $352,500",
      "household ws-h3, Portfolio, By account > Dana HSA: $22,000 → $22,500",
    ]);
  });

  it("moves a named figure that gains or loses a year, or has no value now", () => {
    const file = "tests/baseline/__baseline__/ws-h3.json";
    const years = (withdrawal: unknown, more = {}) =>
      JSON.stringify({ Retirement: { Withdrawal: withdrawal, ...more } });
    const measured = (before: string, after: string) => {
      const m = measureFiles([file], () => [before, after]);
      return [m.changes.map(summaryLine), m.shapes.map(summaryLine)];
    };
    expect(
      measured(
        years({ 2040: 100, 2041: 110 }),
        years({ 2040: 100, 2042: 120 }),
      ),
    ).toEqual([
      [
        "household ws-h3, Retirement, Withdrawal > 2041: $110 → (none)",
        "household ws-h3, Retirement, Withdrawal > 2042: (none) → $120",
      ],
      [],
    ]);
    expect(measured(years({ 2040: 100 }), years(null))[0]).toHaveLength(1);
    // A name added to the list is not a moved figure.
    expect(measured(years(null), years(null, { Tax: 5 }))).toEqual([
      [],
      ["household ws-h3, Retirement, Tax: (none) → $5"],
    ]);
  });

  it("shows a field that appears or goes, and a whole new file", () => {
    expect(changedLeaves({ a: 1 }, { a: 1, b: 2 })).toEqual([
      { field: "b", before: undefined, after: 2 },
    ]);
    const added = fileChanges(
      "tests/baseline/__sync__/ynab.preview.json",
      null,
      "3",
    ).map(summaryLine);
    expect(added).toEqual([
      "household __sync__, ynab.preview, (whole file): (none) → $3",
    ]);
  });

  it("names a sync, text or screen file by its recorded folder", () => {
    const sync = fileChanges(
      "tests/baseline/__sync__/finalize/el-h2.json",
      '{"total":100}',
      '{"total":120}',
    ).map(summaryLine);
    expect(sync).toEqual([
      "household __sync__/finalize, el-h2, total: $100 → $120",
    ]);
    const text = fileChanges(
      "tests/baseline/__text__/el-h1.json",
      '{"flag":true}',
      '{"flag":false}',
    ).map(summaryLine);
    expect(text).toEqual(["household __text__, el-h1, flag: true → false"]);
  });

  it("counts a screen's changed amounts and rates, not its wording", () => {
    const before =
      "Take-Home Pay\n$4,635.16\nSavings rate 12.5%\nAge 62, from 2031\n$4,635.16";
    const reworded = "Take-home pay\n$4,635.16\nSavings rate 12.5%\nAge 63";
    expect(changedScreenFigures(before, reworded)).toEqual([]);
    const moved = before.replace("$4,635.16", "$4,700.00") + "\nOver by −$40";
    expect(changedScreenFigures(before, moved)).toEqual([
      { field: "figure", before: "$4,635.16", after: "$4,700.00" },
      { field: "figure", before: undefined, after: "−$40" },
    ]);
    // Punctuation after a figure is wording.
    expect(
      changedScreenFigures("Save $5,000, then", "Save $5,000; then"),
    ).toEqual([]);
  });

  it("reads a figure's sign, parentheses and suffix", () => {
    const pairs = [
      ["Change -15%", "Change 15%"],
      ["Loss $215,242.05", "Loss ($215,242.05)"],
      ["Net worth $519k", "Net worth $519M"],
    ];
    for (const [was, now] of pairs)
      expect(changedScreenFigures(was!, now!), now).toHaveLength(1);
  });

  it("counts a changed figure whose value shows elsewhere on the page", () => {
    expect(
      changedScreenFigures("A $100\nB $200\nC $100", "A $200\nB $200\nC $100"),
    ).toEqual([{ field: "figure", before: "$100", after: "$200" }]);
    // A card that shows the page's figures again moves none.
    expect(changedScreenFigures("A $100", "A $100\nCard: A $100")).toEqual([]);
  });

  it("counts two figures that trade places, and each link of a chain", () => {
    const moves = (before: string, after: string) =>
      changedScreenFigures(before, after).map((c) => [c.before, c.after]);
    expect(moves("A $100, B $200", "A $200, B $100")).toEqual([
      ["$100", "$200"],
      ["$200", "$100"],
    ]);
    expect(moves("A $100, B $200", "A $200, B $300")).toEqual([
      ["$100", "$200"],
      ["$200", "$300"],
    ]);
    // The same across lines of one changed run.
    expect(moves("A $100\nB $200\nTotal", "A $200\nB $300\nTotal")).toEqual([
      ["$100", "$200"],
      ["$200", "$300"],
    ]);
    // And in a response's prose.
    const file = "tests/baseline/__text__/el-h1.json";
    const m = measureFiles([file], () => [
      JSON.stringify({ why: "Spends $100 now and $200 later." }),
      JSON.stringify({ why: "Spends $200 now and $100 later." }),
    ]);
    expect(m.changes).toHaveLength(2);
  });

  it("counts the amounts in a response's text, and a new field apart", () => {
    const file = "tests/baseline/__text__/el-h1.json";
    const note = (s: string) =>
      JSON.stringify({ "Plan notes": { "For a year": { 2044: s } } });
    const reworded = [
      note("Spends $40,000 a year."),
      note("Spends $40,000 a year, with inflation."),
    ];
    const grown = ['{"a":1}', '{"a":1,"b":2}'];
    const m = measureFiles(
      [file, "tests/baseline/__sync__/ynab.json"],
      (f) => (f === file ? reworded : grown) as [string, string],
    );
    expect([m.changes, m.shapes.map((c) => c.field)]).toEqual([[], ["b"]]);
    const moved = measureFiles([file], () => [
      note("Spends $40,000 a year."),
      note("Spends $42,000 a year."),
    ]);
    expect(moved.changes.map(summaryLine)).toEqual([
      'household __text__, el-h1, Plan notes.For a year.2044: "$40,000" → "$42,000"',
    ]);
    const verdict = measureFiles([file], () => [
      JSON.stringify({ status: "on_track" }),
      JSON.stringify({ status: "behind" }),
    ]);
    expect(verdict.changes).toHaveLength(1);
  });

  it("counts a file added or removed whole apart from moved figures", () => {
    const texts: Record<string, [string | null, string | null]> = {
      "tests/baseline/__baseline__/new.json": [null, '{"a":1}'],
      "tests/baseline/__baseline__/gone.json": ['{"a":1}', null],
      "tests/baseline/__screens__/h1/budget.txt": ["$1.00", "$2.00"],
      "tests/baseline/__baseline__/same.json": ['{"a":1}', '{ "a": 1 }'],
    };
    const m = measureFiles(Object.keys(texts), (f) => texts[f]!);
    expect(countLine(m, "HEAD")).toBe(
      "1 figure(s) moved in 2 baseline file(s) since HEAD.",
    );
    expect(m.added).toEqual(["tests/baseline/__baseline__/new.json"]);
    expect(m.removed).toEqual(["tests/baseline/__baseline__/gone.json"]);
  });

  it("finds nothing when the figures match", () => {
    expect(changedLeaves({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toEqual(
      [],
    );
  });

  it("reads the rev and the limit in any order", () => {
    expect(parseArgs(["origin/v0.11.1"])).toEqual({
      rev: "origin/v0.11.1",
      limit: 200,
    });
    expect(parseArgs(["origin/v0.11.1", "--limit", "5"])).toEqual({
      rev: "origin/v0.11.1",
      limit: 5,
    });
    expect(parseArgs(["--limit", "5", "origin/v0.11.1"])).toEqual({
      rev: "origin/v0.11.1",
      limit: 5,
    });
    expect(parseArgs([])).toEqual({ rev: "HEAD", limit: 200 });
  });
});

describe("vitest-failures", () => {
  it("lists a timeout apart from an assertion failure", () => {
    const failures = splitFailures({
      testResults: [
        {
          name: "/ci/tests/benchmarks/trinity-study.test.ts",
          assertionResults: [
            {
              fullName: "40yr horizon has lower success than 30yr",
              status: "failed",
              failureMessages: ["Error: Test timed out in 15000ms."],
            },
            {
              fullName: "4% SWR → 90-100% success",
              status: "failed",
              failureMessages: ["AssertionError: expected 0.8 to be >= 0.9"],
            },
            { fullName: "3% SWR → ~100% success", status: "passed" },
          ],
        },
      ],
    });
    expect(failures).toEqual({
      timedOut: [
        "tests/benchmarks/trinity-study.test.ts > 40yr horizon has lower success than 30yr",
      ],
      failed: [
        "tests/benchmarks/trinity-study.test.ts > 4% SWR → 90-100% success",
      ],
    });
    expect(summary(failures)).toContain(
      "### Timed out (unknown, not a figure): 1",
    );
  });
});
