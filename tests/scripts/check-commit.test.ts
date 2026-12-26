import { describe, expect, it } from "vitest";
import {
  checkCommit,
  countPriorFixes,
  looksLikeFix,
  notAMove,
  parseMessage,
  parseNumstat,
  trailerValues,
  spotsFromDiff,
  srcLinesChanged,
  type CommitFacts,
} from "../../scripts/check-commit";

const DAY = 86_400;

function facts(
  overrides: Partial<CommitFacts> & { raw?: string } = {},
): CommitFacts {
  const { raw = "fix: keep the gap year\n\nThe draw ran twice.", ...rest } =
    overrides;
  return {
    message: parseMessage(raw),
    files: [{ file: "src/lib/pure/a.ts", added: 10, deleted: 2 }],
    spots: [],
    priorFixes: new Map(),
    ...rest,
  };
}

const rules = (f: CommitFacts) => checkCommit(f).map((warning) => warning.rule);

describe("parseMessage", () => {
  it("splits subject, body and trailers, and drops comment lines", () => {
    const parsed = parseMessage(
      "refactor: move X\n\nWhy it moved.\n\nMechanical: move only\nCo-Authored-By: A <a@b.c>\n# a git comment\n",
    );
    expect(parsed.subject).toBe("refactor: move X");
    expect(parsed.body).toBe("Why it moved.");
    expect(parsed.trailers).toEqual({
      Mechanical: "move only",
      "Co-Authored-By": "A <a@b.c>",
    });
  });
});

describe("checkCommit", () => {
  it("passes a prefixed commit with a body under the limits", () => {
    expect(rules(facts())).toEqual([]);
  });

  it("warns on a subject without a type prefix", () => {
    expect(rules(facts({ raw: "Keep the gap year\n\nBecause." }))).toEqual([
      "prefix",
    ]);
  });

  it("warns on a missing body unless the change is mechanical", () => {
    expect(rules(facts({ raw: "fix: keep the gap year" }))).toEqual(["why"]);
    expect(
      rules(facts({ raw: "refactor: move\n\nMechanical: rename" })),
    ).toEqual([]);
  });

  it("counts src/ lines, not tests or generated files", () => {
    const files = parseNumstat(
      [
        "2800\t0\tsrc/server/tools/generated/chat-docs.json",
        "500\t50\tsrc/lib/pure/a.ts",
        "60\t0\tsrc/lib/pure/b.ts",
        "900\t0\ttests/pure/a.test.ts",
        "500\t500\tsrc/lib/db/sqlite/people.ts",
        "-\t-\tpublic/logo.png",
      ].join("\n"),
    );
    expect(srcLinesChanged(files)).toBe(610);
    expect(rules(facts({ files }))).toEqual(["size"]);
    expect(
      rules(facts({ files, raw: "refactor: split\n\nMechanical: move only" })),
    ).toEqual([]);
  });

  it("lifts the size and engine-file limits only for an owner's Size-exception: with an id and a reason", () => {
    const files = Array.from({ length: 13 }, (_, index) => ({
      file:
        index === 0 ? "src/lib/pure/engine/x.ts" : `src/lib/pure/f${index}.ts`,
      added: 50,
      deleted: 0,
    }));
    const body = "fix(engine): walk\n\nThe walk, its pricing and its start.";
    expect(rules(facts({ files, raw: body }))).toEqual([
      "size",
      "engine-files",
    ]);
    expect(
      rules(
        facts({
          files,
          raw: `${body}\n\nSize-exception: owner Q-BF1-size, they change together`,
        }),
      ),
    ).toEqual([]);
    for (const value of ["owner Q-BF1-size", "owner , reason", "Q-1, reason"])
      expect(
        rules(facts({ files, raw: `${body}\n\nSize-exception: ${value}` })),
      ).toEqual(["size-exception", "size", "engine-files"]);
  });

  it("keeps every other rule under a Size-exception:", () => {
    const files = [
      { file: "src/lib/pure/engine/x.ts", added: 700, deleted: 0 },
    ];
    expect(
      rules(
        facts({
          files,
          raw: "keep the gap year\n\nThe draw ran twice.\n\nSize-exception: owner Q-9, one commit",
        }),
      ),
    ).toEqual(["prefix"]);
  });

  it("allows 600 src/ lines exactly", () => {
    const files = [{ file: "src/a.ts", added: 300, deleted: 300 }];
    expect(rules(facts({ files }))).toEqual([]);
    const over = [{ file: "src/a.ts", added: 301, deleted: 300 }];
    expect(rules(facts({ files: over }))).toEqual(["size"]);
  });

  it("limits an engine or tax commit to 12 src/ files", () => {
    const files = Array.from({ length: 13 }, (_, index) => ({
      file:
        index === 0 ? "src/lib/pure/engine/x.ts" : `src/lib/pure/f${index}.ts`,
      added: 1,
      deleted: 0,
    }));
    expect(rules(facts({ files }))).toEqual(["engine-files"]);
    expect(rules(facts({ files: files.slice(0, 12) }))).toEqual([]);
    const outsideEngine = files.map((change, index) =>
      index === 0 ? { ...change, file: "src/lib/pure/f0.ts" } : change,
    );
    expect(rules(facts({ files: outsideEngine }))).toEqual([]);
  });

  it("leaves docs and generated files out of the engine-file limit", () => {
    const twelve = Array.from({ length: 12 }, (_, index) => ({
      file:
        index === 0 ? "src/lib/pure/engine/x.ts" : `src/lib/pure/f${index}.ts`,
      added: 1,
      deleted: 0,
    }));
    for (const extra of [
      "src/lib/pure/engine/ARCHITECTURE.md",
      "src/lib/generated/engine-hash.ts",
      "src/lib/db/sqlite/people.ts",
      "src/lib/db/schema-sqlite.ts",
    ])
      expect(
        rules(
          facts({ files: [...twelve, { file: extra, added: 1, deleted: 0 }] }),
        ),
      ).toEqual([]);
    expect(
      rules(
        facts({
          files: [
            ...twelve,
            { file: "src/lib/pure/f12.ts", added: 1, deleted: 0 },
          ],
        }),
      ),
    ).toEqual(["engine-files"]);
    // A commit whose only engine file is a doc is not an engine commit.
    const docsOnlyInEngine = [
      ...twelve.map((change, index) =>
        index === 0
          ? { ...change, file: "src/lib/pure/engine/ARCHITECTURE.md" }
          : change,
      ),
      { file: "src/lib/pure/f12.ts", added: 1, deleted: 0 },
      { file: "src/lib/pure/f13.ts", added: 1, deleted: 0 },
    ];
    expect(rules(facts({ files: docsOnlyInEngine }))).toEqual([]);
  });

  it("counts the engine and tax code in lib/pure, not the other areas", () => {
    const thirteen = (first: string) =>
      Array.from({ length: 13 }, (_, index) => ({
        file: index === 0 ? first : `src/lib/pure/budget/f${index}.ts`,
        added: 1,
        deleted: 0,
      }));
    for (const first of [
      "src/lib/pure/engine/projection.ts",
      "src/lib/pure/tax/brackets.ts",
      "src/lib/tax-data/2027.ts",
      "src/lib/config/tax-tables.ts",
      // Withholding and the IRS limits are tax law too.
      "src/lib/pure/paycheck/per-check.ts",
      "src/lib/pure/contributions/irs-limits.ts",
    ]) {
      expect(rules(facts({ files: thirteen(first) }))).toEqual([
        "engine-files",
      ]);
    }
    for (const first of [
      "src/lib/pure/contributions/contribution-totals.ts",
      "src/lib/pure/savings/savings.types.ts",
    ]) {
      expect(rules(facts({ files: thirteen(first) }))).toEqual([]);
    }
  });

  it("asks for a Concept: trailer on a second fix in one spot", () => {
    const priorFixes = new Map([["src/lib/pure/a.ts::draw", 1]]);
    expect(rules(facts({ priorFixes }))).toEqual(["second-fix"]);
    const withConcept = facts({
      priorFixes,
      raw: "fix: keep the gap year\n\nWhy.\n\nConcept: none, a typo",
    });
    expect(rules(withConcept)).toEqual([]);
  });

  it("sends a third fix to the advisor even with a Concept: trailer", () => {
    const priorFixes = new Map([["src/lib/pure/a.ts::draw", 2]]);
    const withConcept = facts({
      priorFixes,
      raw: "fix: keep the gap year\n\nWhy.\n\nConcept: gap-year draw",
    });
    expect(rules(withConcept)).toEqual(["third-fix"]);
  });

  it("passes a third fix the advisor passed, recorded in an Advisor: trailer", () => {
    const priorFixes = new Map([["src/lib/pure/a.ts::draw", 2]]);
    const message = (advisor: string) =>
      facts({
        priorFixes,
        raw: `fix: keep the gap year\n\nWhy.\n\nConcept: gap-year draw\nAdvisor: ${advisor}`,
      });
    expect(rules(message("PASS (round 3)"))).toEqual([]);
    expect(rules(message("BLOCK (round 2)"))).toEqual(["third-fix"]);
  });

  it("asks a revert for its own reason, beyond git's boilerplate line", () => {
    const boilerplate =
      "This reverts commit 0bad0a56cadb4750ae191f7117d30bb9f25be6eb.";
    expect(
      rules(facts({ raw: `Revert "perf: memoize rows"\n\n${boilerplate}` })),
    ).toEqual(["prefix", "revert-reason"]);
    expect(
      rules(facts({ raw: `revert(paycheck): undo X\n\n${boilerplate}` })),
    ).toEqual(["revert-reason"]);
    expect(
      rules(
        facts({
          raw: `revert(paycheck): undo X\n\n${boilerplate}\n\nIt dropped a stored value.`,
        }),
      ),
    ).toEqual([]);
    expect(
      rules(
        facts({
          raw: `revert: undo X\n\n${boilerplate}\n\nWhy: it dropped a stored value.`,
        }),
      ),
    ).toEqual([]);
  });

  it("reads a reason written as a trailer, and both of git revert -m's lines as boilerplate", () => {
    const boilerplate =
      "This reverts commit 0bad0a56cadb4750ae191f7117d30bb9f25be6eb.";
    for (const reason of [
      "Cause: it dropped a stored value.",
      "Regression: net pay moved for every household.",
    ])
      expect(
        rules(facts({ raw: `revert: undo X\n\n${boilerplate}\n\n${reason}` })),
      ).toEqual([]);
    expect(
      rules(
        facts({
          raw: `revert: undo X\n\n${boilerplate}\n\nCo-Authored-By: A <a@b.c>\nVisible: none`,
        }),
      ),
    ).toEqual(["revert-reason"]);
    const merge =
      "This reverts commit 0bad0a56cadb4750ae191f7117d30bb9f25be6eb, reversing\nchanges made to 1234567890abcdef1234567890abcdef12345678.";
    expect(rules(facts({ raw: `revert: undo the merge\n\n${merge}` }))).toEqual(
      ["revert-reason"],
    );
    expect(
      rules(
        facts({
          raw: `revert: undo the merge\n\n${merge}\n\nIt broke sign-in.`,
        }),
      ),
    ).toEqual([]);
  });

  it("leaves a commit that only mentions a revert alone", () => {
    expect(
      rules(facts({ raw: "fix: restore X\n\nThis reverts commit abc1234." })),
    ).toEqual([]);
  });

  it("ignores prior fixes on a commit that isn't a fix", () => {
    const priorFixes = new Map([["src/lib/pure/a.ts::draw", 3]]);
    expect(
      rules(facts({ priorFixes, raw: "feat: add a card\n\nWhy." })),
    ).toEqual([]);
  });
});

describe("trailerValues", () => {
  it("returns every value of a repeated trailer, which parseMessage keeps once", () => {
    const raw =
      "chore: x\n\nWhy.\n\nRatchet-raise: a.json — one\nRatchet-raise: b.json — two\n# Ratchet-raise: c.json — comment\n";
    expect(trailerValues(raw, "Ratchet-raise")).toEqual([
      "a.json — one",
      "b.json — two",
    ]);
    expect(parseMessage(raw).trailers["Ratchet-raise"]).toBe("b.json — two");
  });
});

describe("notAMove", () => {
  const renamed = parseNumstat(
    "2\t2\tsrc/lib/{calculators => pure/tax}/a.ts\n1\t1\tsrc/b.ts",
  );
  const diff = (body: string[]) =>
    [
      "diff --git a/src/b.ts b/src/b.ts",
      "--- a/src/b.ts",
      "+++ b/src/b.ts",
      "@@ -1 +1 @@",
      ...body,
    ].join("\n");

  it("passes a rename whose other lines are import and path rewrites", () => {
    expect(
      notAMove(
        renamed,
        diff([
          '-import { a } from "@/lib/calculators/a";',
          '+import { a } from "@/lib/pure/tax/a";',
          "@@ -9 +9 @@",
          // Split so the vi.mock target check doesn't read sample text as a mock.
          "-vi." + 'mock("@/lib/calculators/a", () => ({}));',
          "+vi." + 'mock("@/lib/pure/tax/a", () => ({}));',
          "@@ -20,2 +21,3 @@",
          " import {",
          "+  shared,",
          ' } from "./shared";',
          "diff --git a/sizes.json b/sizes.json",
          "--- a/sizes.json",
          "+++ b/sizes.json",
          "@@ -40 +41 @@",
          '-  "src/lib/calculators/a.ts": 500,',
          "@@ -60 +60 @@",
          '+  "src/lib/pure/tax/a.ts": 500',
        ]),
      ),
    ).toBeUndefined();
  });

  it("reads a lone name as an import only inside an import statement", () => {
    expect(
      notAMove(renamed, diff([" total(", "-  taxYear,", "+  year,", " );"])),
    ).toMatch(/2 changed line\(s\) are neither imports/);
  });

  it("fails without a rename, or with a changed line that isn't a path", () => {
    expect(notAMove(parseNumstat("1\t1\tsrc/b.ts"), diff([]))).toBe(
      "git sees no rename and no code moved between files",
    );
    expect(
      notAMove(renamed, diff(["-  return total * 2;", "+  return total * 3;"])),
    ).toMatch(/2 changed line\(s\) are neither imports nor path rewrites/);
  });

  it("fails a line taken out in one place and put back in another, though the two read alike once joined", () => {
    // Two lines swapped: git keeps one and moves the other past it, so each
    // side holds the same one changed line, in different changes.
    expect(
      notAMove(
        renamed,
        diff([
          " function f() {",
          "+  const b = 2;",
          "   const a = 1;",
          "-  const b = 2;",
          "   return a + b;",
          " }",
        ]),
      ),
    ).toMatch(/changed line\(s\)|not whole top-level statements/);
  });

  it("makes checkCommit refuse the exemption for a commit that isn't a move", () => {
    const files = [{ file: "src/a.ts", added: 400, deleted: 300 }];
    expect(
      rules(
        facts({
          files,
          raw: "refactor: rename\n\nWhy.\n\nMechanical: move only",
          notMechanical: "git sees no rename",
        }),
      ),
    ).toEqual(["mechanical", "size"]);
  });
});

describe("looksLikeFix", () => {
  it("reads a fix: prefix, or the word fix in an unprefixed subject", () => {
    expect(looksLikeFix("fix(engine): x")).toBe(true);
    expect(looksLikeFix("Fixes the RMD year")).toBe(true);
    expect(looksLikeFix("feat: prefix the subject")).toBe(false);
    expect(looksLikeFix("feat: fix the subject line")).toBe(false);
  });
});

describe("spotsFromDiff", () => {
  it("names the function each src/ hunk sits in", () => {
    const diff = [
      "diff --git a/src/lib/pure/a.ts b/src/lib/pure/a.ts",
      "--- a/src/lib/pure/a.ts",
      "+++ b/src/lib/pure/a.ts",
      "@@ -10,2 +10,2 @@ export function computeDraw(input: DrawInput) {",
      "@@ -40 +40 @@ const routeTiers = (tiers: Tier[]) => {",
      "@@ -60 +60 @@ export class Ledger {",
      "@@ -70 +70 @@",
      "+++ b/tests/pure/a.test.ts",
      '@@ -1 +1 @@ describe("x", () => {',
    ].join("\n");
    expect(spotsFromDiff(diff)).toEqual([
      "src/lib/pure/a.ts::computeDraw",
      "src/lib/pure/a.ts::routeTiers",
      "src/lib/pure/a.ts::Ledger",
    ]);
  });

  it("names a hunk that only deletes a function by the function it deletes", () => {
    const diff = [
      "diff --git a/src/lib/pure/a.ts b/src/lib/pure/a.ts",
      "--- a/src/lib/pure/a.ts",
      "+++ b/src/lib/pure/a.ts",
      "@@ -20,6 +19,0 @@ export function computeDraw(input: DrawInput) {",
      "-",
      "-/** The tier a draw starts from. */",
      "-export function firstTier(tiers: Tier[]) {",
      "-  const tier = tiers[0];",
      "-  return tier;",
      "-}",
      "@@ -40,2 +33,0 @@ const routeTiers = (tiers: Tier[]) => {",
      "-  const skipped = tiers.length;",
      "-  log(skipped);",
      "diff --git a/src/lib/pure/b.ts b/src/lib/pure/b.ts",
      "--- a/src/lib/pure/b.ts",
      "+++ b/src/lib/pure/b.ts",
      "@@ -5,3 +4,0 @@ export function keep() {",
      "-const dropTier = async (tier: Tier) => {",
      "-  return tier;",
      "-};",
    ].join("\n");
    expect(spotsFromDiff(diff)).toEqual([
      "src/lib/pure/a.ts::firstTier",
      "src/lib/pure/a.ts::routeTiers",
      "src/lib/pure/b.ts::dropTier",
    ]);
  });
});

describe("countPriorFixes", () => {
  const now = 1_800_000_000;
  const spot = "src/lib/pure/a.ts::computeDraw";
  const history = [
    { sha: "a", time: now - 5 * DAY, subject: "fix: draw", spots: [spot] },
    {
      sha: "b",
      time: now - 10 * DAY,
      subject: "Fix the draw again",
      spots: [spot],
    },
    { sha: "c", time: now - 40 * DAY, subject: "fix: too old", spots: [spot] },
    {
      sha: "d",
      time: now - 2 * DAY,
      subject: "feat: not a fix",
      spots: [spot],
    },
    {
      sha: "e",
      time: now - 1 * DAY,
      subject: "fix: elsewhere",
      spots: ["src/b.ts::other"],
    },
    { sha: "f", time: now + DAY, subject: "fix: later", spots: [spot] },
  ];

  it("counts earlier fix commits in the 30-day window that touched the spot", () => {
    expect(countPriorFixes([spot], now, history).get(spot)).toBe(2);
  });

  it("leaves out the commit being checked", () => {
    expect(
      countPriorFixes([spot], now - 5 * DAY + 1, history, "a").get(spot),
    ).toBe(1);
  });
});
