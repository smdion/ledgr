/** The chat's docs extract (scripts/gen-chat-docs.ts): household text with
 *  no code names, plan ids or releases, and the committed file current. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CHAT_DOCS_PATH,
  CONTRIBUTOR_REFERENCE,
  chatCalculations,
  chatDocs,
  chatGlossary,
  figureCheckCounts,
  gapsProblems,
  householdText,
} from "../../scripts/gen-chat-docs";
import { splitGaps } from "../../scripts/calculations-tested";
import {
  figureCheckExcerpts,
  methodologyExcerpts,
  securityExcerpts,
} from "../../scripts/chat-docs-methodology";
import { FIGURE_CHECKS_PATH, figureChecks } from "../../scripts/figure-checks";

const root = path.join(__dirname, "../..");

describe("householdText", () => {
  it("writes the docs' own words in plain ones", () => {
    expect(householdText("Owner design: the margin is owner design")).toBe(
      "Ledgr's own rule: the margin is Ledgr's own rule",
    );
    expect(householdText("Last year's MAGI sets the tier")).toBe(
      "Last year's modified adjusted gross income sets the tier",
    );
    // In brackets, the plain name is already before it.
    expect(householdText("Your income for this limit (MAGI) is up")).toBe(
      "Your income for this limit (MAGI) is up",
    );
    // The glossary's term stays as the screens write it.
    expect(
      chatGlossary(
        "## Tax\n| Term | Meaning |\n| --- | --- |\n| **MAGI** | An income. |\n| **NIIT** | A tax on MAGI. |",
      ),
    ).toBe(
      "Tax:\n- MAGI: An income.\n- NIIT: A tax on modified adjusted gross income.",
    );
  });

  it("leaves out asides and clauses a contributor reads", () => {
    expect(
      householdText(
        "Owner design: `assessPlan` is the judge (DESIGN § Plan judge); floor kept (decision F7)",
      ),
    ).toBe("floor kept");
    expect(
      householdText(
        "Deflated at the row's start (RULES § Known Gaps), up to a year high; until v0.12 (F3)",
      ),
    ).toBe("Deflated at the row's start, up to a year high");
    expect(householdText("A rate (3.5% or 4%) by age[^sim-a]")).toBe(
      "A rate (3.5% or 4%) by age",
    );
  });

  it("keeps an outer aside whose inner aside it drops", () => {
    expect(householdText("Net worth (a ratio (`fn`) by age). Then more.")).toBe(
      "Net worth (a ratio by age). Then more.",
    );
  });
});

describe("the extract", () => {
  it("flattens glossary rows to term lines, household sections only", () => {
    const glossary = [
      "## Ledgr terms",
      "",
      "| Term | Meaning |",
      "| --- | --- |",
      "| **Budget** | Today's budget. In code, `budgets` is its table. |",
      "## Architecture / dev",
      "| Term | Meaning |",
      "| --- | --- |",
      "| **tRPC** | The API layer. |",
    ].join("\n");
    expect(chatGlossary(glossary)).toBe(
      "Ledgr terms:\n- Budget: Today's budget.",
    );
  });

  it("leaves out finding, plan and roadmap ids, doc paths and dated decisions", () => {
    for (const leak of [
      "A rule (engine/H6:2037).",
      "A rule (engine/ARCHITECTURE.md § One year).",
      "The year's paydays (J6).",
      "Built per roadmap R29 Part B.",
      "Kept (owner decision, 2026-10-31).",
    ])
      expect(householdText(leak), leak).not.toMatch(CONTRIBUTOR_REFERENCE);
    // Statute and publication citations stay.
    expect(householdText("IRS Pub 590-B Table III; IRC §401(k); W-4.")).toBe(
      "IRS Pub 590-B Table III; IRC §401(k); W-4.",
    );
  });

  it("is current with the docs (pnpm docs:update writes it), with no contributor reference", () => {
    const committed: unknown = JSON.parse(
      fs.readFileSync(path.join(root, CHAT_DOCS_PATH), "utf8"),
    );
    const built = chatDocs(root);
    expect(committed).toEqual(built);
    const { notes, rows, notModelled } = built.calculations;
    const texts = [
      ...built.glossary.split("\n"),
      ...Object.values(notes),
      ...rows.flatMap((r) => [
        r.computes,
        r.authority,
        r.status,
        r.tests,
        r.gaps,
      ]),
      ...notModelled.flatMap((r) => [r.rule, r.authority, r.affects]),
      ...built.methodology.flatMap((e) => e.text),
    ];
    for (const text of texts) {
      expect(text).not.toMatch(CONTRIBUTOR_REFERENCE);
      expect(text.replace(/^- MAGI:|\(MAGI\)/g, "")).not.toMatch(
        /\bregister\b|\bMAGI\b|owner design/i,
      );
    }
  });

  it("says in a sentence how each row is tested", () => {
    const row = (id: string, test: string, tested: string) =>
      `| ${id} | a | f | Owner design | Owner design | — | ${test} | ${tested} | — |`;
    const doc = [
      "## Engine",
      "| Id | Computes | Function | Authority | Status | Checked for | Test | Tested | Gaps |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      row(
        "ENG-01",
        "`a.test.ts`: independent",
        "`a.test.ts`: 2 passing, 1 expected failure",
      ),
      row("ENG-02", "`b.test.ts`: self-derived", "`b.test.ts`: 1 passing"),
      row("ENG-03", "`c.test.ts`: independent", "`c.test.ts`: table check"),
      row(
        "ENG-04",
        "`d.test.ts`: self-derived",
        "`d.test.ts`: 2 expected failures",
      ),
      row("ENG-05", "`e.test.ts`: not independent", "None"),
      row("ENG-06", "None", "None"),
      "## Rules Ledgr doesn't model",
      "| Rule | Authority | Who it affects |\n| --- | --- | --- |",
    ].join("\n");
    const { rows } = chatCalculations(doc);
    expect(rows.map((r) => r.tests)).toEqual([
      "2 test cases worked out by hand pass. 1 more is known to fail today.",
      "1 test case worked out by hand passes.",
      "A test compares it with an expected value worked out apart from Ledgr.",
      "2 test cases worked out by hand are known to fail today.",
      "Tested only against Ledgr: its tests hold Ledgr's own results or check a range.",
      "No test holds it.",
    ]);
    expect(rows[0]).toMatchObject({
      authority: "Ledgr's own rule",
      status: "Ledgr's own rule",
    });
  });

  it("sends a row's limits to the chat and keeps its code notes out", () => {
    const { rows } = chatDocs(root).calculations;
    const gaps = (id: string) => rows.find((row) => row.id === id)?.gaps;
    // A row with only a code note reads as none known.
    expect(gaps("HH-22")).toBe("none known");
    expect(gaps("PAY-10")).toBe(
      "Past the wage base, the per-check figure averages the job's checks this year; the year schedule shows each check.",
    );
    for (const row of rows) {
      expect(row.authority).not.toBe("");
      expect(row.gaps).not.toMatch(/\bCode:/);
    }
  });

  it("splits a Gaps cell at its Code: sentences", () => {
    expect(
      splitGaps("A limit. Code: a note. Code: more; Another limit."),
    ).toEqual({
      user: "A limit. Another limit.",
      code: ["a note.", "more;"],
    });
    expect(splitGaps("Code: all of it")).toEqual({
      user: "",
      code: ["all of it"],
    });
  });

  it("fails a code phrase in the user part and a broken Code: mark", () => {
    const doc = (gaps: string) =>
      [
        "## Engine",
        "| Id | Computes | Function | Authority | Status | Checked for | Test | Tested | Gaps |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        `| ENG-01 | a | f | Owner design | Owner design | — | None | None | ${gaps} |`,
      ].join("\n");
    expect(gapsProblems(doc("A limit. Code: a note about `code`."))).toEqual(
      [],
    );
    expect(gapsProblems(doc("The cap reads `capSpec` today."))).toHaveLength(1);
    expect(gapsProblems(doc("No direct test"))).toHaveLength(1);
    expect(gapsProblems(doc("A limit (see `f.ts`)."))).toEqual([]);
    expect(gapsProblems(doc("A limit, Code: a note"))).toHaveLength(1);
    expect(gapsProblems(doc("A limit. Code:"))).toHaveLength(1);
  });

  it("keeps docs/CALCULATIONS.md's Gaps cells in two parts", () => {
    const doc = fs.readFileSync(
      path.join(root, "docs/CALCULATIONS.md"),
      "utf8",
    );
    expect(gapsProblems(doc)).toEqual([]);
  });

  it("keeps the Methodology sentences that hold a setting's or a product's name", () => {
    const lines = chatDocs(root).methodology.flatMap((e) => e.text);
    const text = lines.join("\n");
    expect(text).toContain("When gross up for taxes is enabled");
    expect(text).toContain("(1 + limit growth rate)^year");
    expect(text).toContain("salary × contribution rate");
    expect(text).toContain("changing contribution rate in 2030");
    expect(text).toContain("cFIREsim");
    expect(text).not.toContain("()");
    // A code name the pages gain needs its words in chat-docs-methodology.ts.
    const raw = methodologyExcerpts().flatMap((e) => e.text);
    for (const line of raw)
      expect(line).not.toMatch(/\b(?!cFIREsim\b)[a-z]+[A-Z]\w*/);
  });

  it("carries every line of the chat's security page", () => {
    const { security } = chatDocs(root);
    // A clause householdText read as a contributor's would be missing here.
    expect(security).toEqual(
      securityExcerpts().map(({ heading, text }) => ({ heading, text })),
    );
    expect(security.map((part) => part.heading)).toEqual([
      null,
      "Where it goes",
      "What is sent",
      "What each lookup sends",
      "What is held back",
      "Who can see and change what",
      "The key",
      "What Ledgr keeps and logs",
      "What is not protected",
    ]);
  });

  it("carries Help's figure checks page whole, its counts current with the docs", () => {
    const counts = figureCheckCounts(root);
    const committed: unknown = JSON.parse(
      fs.readFileSync(path.join(root, FIGURE_CHECKS_PATH), "utf8"),
    );
    expect(committed).toEqual(counts);
    const { figureChecks } = chatDocs(root);
    expect(figureChecks).toEqual(
      figureCheckExcerpts(counts).map(({ heading, text }) => ({
        heading,
        text,
      })),
    );
    expect(figureChecks.map((part) => part.heading)).toEqual([
      null,
      "Tested against outside sources",
      "Ledgr’s own rules",
      "What is tested only against Ledgr itself",
      "What is left out",
      "Forecasts, not predictions",
    ]);
    const text = JSON.stringify(figureChecks);
    expect(text).toContain(
      `${counts.lawHandWorked} calculations that follow a law or publication have test cases`,
    );
    expect(text).toContain(
      `${counts.lawPassingCases} pass and ${counts.lawExpectedFailures} are known to fail today`,
    );
    expect(text).toContain(
      `${counts.rulePassingCases} pass and ${counts.ruleExpectedFailures} are known to fail today`,
    );
    expect(text).not.toMatch(/\bregister\b|\bMAGI\b|Owner design/i);
  });

  it("counts the register's rows by status, test and answer-key cases", () => {
    const header =
      "| Id | Computes | Function | Authority | Status | Checked for | Test | Tested | Gaps |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |";
    const doc = [
      "## Tax",
      header,
      "| TAX-01 | a | f | IRC | Verified | 2027 | `a.test.ts`: independent | `a.test.ts`: 2 passing, 1 expected failure | none |",
      "| TAX-02 | b | f | IRC | Unverified | 2027 | `b.test.ts`: self-derived | None | none |",
      "| TAX-03 | c | f | IRC | Verified | 2027 | `c.test.ts`: independent | `c.test.ts`: table check | none |",
      "## Engine",
      header,
      "| ENG-01 | d | f | Owner design | Owner design | — | `d.test.ts`: self-derived | `d.test.ts`: 3 passing | — |",
      "| ENG-02 | e | f | Arithmetic | Arithmetic | — | None | None | — |",
      // A table check alone, on a test that says it isn't independent.
      "| ENG-03 | f | f | Arithmetic | Arithmetic | — | `e.test.ts`: not independent | `e.test.ts`: table check | — |",
      // Only a case that fails today: its answer is still from outside.
      "| ENG-04 | g | f | Owner design | Owner design | — | `g.test.ts`: self-derived | `g.test.ts`: 1 expected failure | — |",
      "## Rules Ledgr doesn't model",
      "",
      "| Rule | Authority | Who it affects |\n| --- | --- | --- |\n| State tax | State law | Most |",
    ].join("\n");
    expect(figureChecks(doc)).toEqual({
      calculations: 7,
      verified: 2,
      unverified: 1,
      lawHandWorked: 1,
      ruleHandWorked: 2,
      lawPassingCases: 2,
      lawExpectedFailures: 1,
      rulePassingCases: 3,
      ruleExpectedFailures: 1,
      ownRules: 2,
      arithmetic: 2,
      ownOutputOnly: 3,
      notModelled: 1,
    });
  });

  it("refuses a doc missing the not-modelled section or a column it counts", () => {
    const header =
      "| Id | Computes | Function | Authority | Status | Checked for | Test | Tested | Gaps |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |";
    const row =
      "| TAX-01 | a | f | IRC | Verified | 2027 | None | None | none |";
    const notModelled =
      "## Rules Ledgr doesn't model\n\n| Rule | Authority | Who it affects |\n| --- | --- | --- |\n| State tax | State law | Most |";
    expect(() => figureChecks(["## Tax", header, row].join("\n"))).toThrow(
      /Rules Ledgr doesn't model/,
    );
    const noTested = [
      "## Tax",
      "| Id | Computes | Function | Authority | Status | Checked for | Test | Gaps |\n| --- | --- | --- | --- | --- | --- | --- | --- |",
      "| TAX-01 | a | f | IRC | Verified | 2027 | None | none |",
      notModelled,
    ].join("\n");
    expect(() => figureChecks(noTested)).toThrow(/Tested column/);
  });

  it("reads the Methodology parts kept in their own files", () => {
    const simulation = methodologyExcerpts().filter(
      (e) => e.page === "Simulation Methodology",
    );
    const figures = simulation.find(
      (e) => e.heading === "Asset class parameters",
    );
    expect(figures?.text.join(" ")).toContain(
      "Market history is Ledgr's own calculation from public market data",
    );
    expect(figures?.text.join(" ")).toContain("Vanguard's 30-year forecasts");
  });

  it("reads every register row, and the Methodology pages without their examples", () => {
    const built = chatDocs(root);
    expect(built.calculations.rows.length).toBeGreaterThan(200);
    expect(built.calculations.notModelled.length).toBeGreaterThan(10);
    const pages = new Set(built.methodology.map((e) => e.page));
    expect([...pages]).toEqual([
      "Accumulation Methodology",
      "Decumulation Methodology",
      "Simulation Methodology",
    ]);
    for (const excerpt of built.methodology) {
      expect(excerpt.heading ?? "").not.toMatch(/^Example/);
      for (const line of excerpt.text) expect(line).not.toMatch(/^Example/);
    }
  });
});
