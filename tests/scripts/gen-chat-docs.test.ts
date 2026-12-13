/** The chat's docs extract (scripts/gen-chat-docs.ts): household text with
 *  no code names, plan ids or releases, and the committed file current. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CHAT_DOCS_PATH,
  CONTRIBUTOR_REFERENCE,
  chatDocs,
  chatGlossary,
  householdText,
} from "../../scripts/gen-chat-docs";
import {
  methodologyExcerpts,
  securityExcerpts,
} from "../../scripts/chat-docs-methodology";

const root = path.join(__dirname, "../..");

describe("householdText", () => {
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
      ...rows.flatMap((r) => [r.computes, r.authority, r.gaps]),
      ...notModelled.flatMap((r) => [r.rule, r.authority, r.affects]),
      ...built.methodology.flatMap((e) => e.text),
    ];
    for (const text of texts) expect(text).not.toMatch(CONTRIBUTOR_REFERENCE);
  });

  it("says so when part of a row's known gaps is left out", () => {
    const { rows } = chatDocs(root).calculations;
    const gaps = rows.find((row) => row.id === "SIM-05")?.gaps;
    expect(gaps).toMatch(/^Preset glide paths untested\. .*known limit/);
    for (const row of rows) expect(row.authority).not.toBe("");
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
      "What is held back",
      "Who can see and change what",
      "The key",
      "What Ledgr keeps and logs",
      "What is not protected",
    ]);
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
