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
    for (const line of built.glossary.split("\n"))
      expect(line).not.toMatch(CONTRIBUTOR_REFERENCE);
  });
});
