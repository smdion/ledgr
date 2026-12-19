/** explain_ledgr (src/server/tools/explain-ledgr.ts): how Ledgr works, by
 *  topic, from the generated docs extract. Every result is general. */
import { describe, it, expect } from "vitest";
import docs from "@/server/tools/generated/chat-docs.json";
import { partsOf } from "@/server/chat/answer";
import {
  numberTokens,
  SECOND_PERSON,
  SENTENCE_END,
} from "@/server/chat/cite-scan";
import { CALCULATION_ALIASES } from "@/server/tools/explain-aliases";
import { explainLedgr, explainLedgrTool } from "@/server/tools/explain-ledgr";

const ids = new Set(docs.calculations.rows.map((row) => row.id));

function calculation(query: string) {
  const result = explainLedgr({ topic: "calculation", query });
  if (!result.found) throw new Error(`nothing found for ${result.tried}`);
  if (!("rows" in result)) throw new Error("not a calculation answer");
  return result;
}

describe("explain_ledgr", () => {
  it("maps every alias to rows the register holds", () => {
    for (const [phrase, rows] of Object.entries(CALCULATION_ALIASES)) {
      expect(phrase, phrase).toBe(phrase.toLowerCase());
      for (const id of rows) expect(ids, `${phrase} → ${id}`).toContain(id);
    }
  });

  it("gives a calculation id's row with its authority, status and known gaps", () => {
    const result = calculation("SIM-09");
    expect(result.rows).toEqual([
      expect.objectContaining({
        id: "SIM-09",
        computes: expect.any(String),
        authority: expect.any(String),
        status: expect.any(String),
        knownGaps: expect.any(String),
      }),
    ]);
    expect(result.about).toMatch(/none are here/);
  });

  it("sends each row's test results, in words a household can be told", () => {
    for (const id of ["SIM-09", "TAX-04"]) {
      const [row] = calculation(id).rows;
      expect(row?.tests, id).toBe(
        docs.calculations.rows.find((r) => r.id === id)?.tests,
      );
      expect(row?.tests, id).toMatch(/\.$/);
    }
    expect(calculation("TAX-04").rows[0]?.tests).toMatch(
      /^\d+ test cases worked out by hand pass\.$/,
    );
    expect(explainLedgrTool.description).not.toMatch(/\bregister\b/i);
  });

  it("finds a term's rows through its alias first, three at most", () => {
    const result = calculation("How is the Spending raise used?");
    expect(result.rows.map((row) => row.id).slice(0, 2)).toEqual([
      "WDR-07",
      "ENG-09",
    ]);
    expect(result.rows.length).toBeLessThanOrEqual(3);
  });

  it("names a rule Ledgr doesn't model", () => {
    const result = calculation("state income tax");
    expect(result.rulesLedgrDoesNotModel?.rows).toContainEqual(
      expect.objectContaining({ rule: "State and local tax" }),
    );
  });

  it("sends at most two Methodology excerpts, each within the cap", () => {
    const result = calculation("guardrails spending strategy");
    expect(result.methodology.length).toBeGreaterThan(0);
    expect(result.methodology.length).toBeLessThanOrEqual(2);
    for (const excerpt of result.methodology)
      expect(excerpt.text.length).toBeLessThanOrEqual(1500);
  });

  it("finds a term only the Methodology text covers", () => {
    const result = calculation("interpolation");
    expect(result.rows).toEqual([]);
    expect(result.rulesLedgrDoesNotModel).toBeUndefined();
    expect(result.methodology.length).toBeGreaterThan(0);
  });

  it("says what it tried when nothing matches", () => {
    expect(explainLedgr({ topic: "calculation", query: "zzqx" })).toEqual({
      found: false,
      topic: "calculation",
      basis: "general",
      tried: "zzqx",
      hint: expect.any(String),
    });
    expect(
      explainLedgr({ topic: "calculation", query: "ENG-999" }),
    ).toMatchObject({ found: false });
  });

  it("asks for a query on the calculation topic", () => {
    expect(explainLedgr({ topic: "calculation" })).toMatchObject({
      found: false,
      hint: expect.stringMatching(/query/),
    });
  });

  it("answers the privacy topic with the whole security page, whatever the query", () => {
    for (const given of [
      { topic: "privacy" as const },
      { topic: "privacy" as const, query: "state income tax" },
    ]) {
      const result = explainLedgr(given);
      expect(result).toMatchObject({
        found: true,
        topic: "privacy",
        chatSecurity: docs.security,
      });
      expect(result).not.toHaveProperty("rows");
    }
    const text = JSON.stringify(docs.security);
    expect(text).toContain("does not anonymize");
    expect(text).toContain("error log records");
    expect(text).toContain("A restore by anyone else keeps today");
  });

  it("answers the trust topic with the whole figure checks page", () => {
    const result = explainLedgr({ topic: "trust" });
    expect(result).toMatchObject({
      found: true,
      topic: "trust",
      figureChecks: docs.figureChecks,
    });
    expect(result).not.toHaveProperty("rows");
    const text = JSON.stringify(docs.figureChecks);
    expect(text).toContain("worked out by hand from it, not by running Ledgr");
    expect(text).toContain("not that the code follows it");
    expect(text).toContain("known to fail today");
    expect(text).toContain("A mistake in the code can pass such a test");
    expect(text).toContain("so no figure is a promise");
  });

  it("marks every result general: how Ledgr works, never the household's", () => {
    for (const result of [
      explainLedgr({ topic: "calculation", query: "SIM-09" }),
      explainLedgr({ topic: "calculation", query: "zzqx" }),
      explainLedgr({ topic: "privacy" }),
      explainLedgr({ topic: "trust" }),
    ])
      expect(result).toMatchObject({ basis: "general" });
    expect(explainLedgrTool.description).toMatch(/general/i);
  });

  it("sends the privacy page whole, but asks for a short answer from it", () => {
    expect(explainLedgrTool.description).toMatch(
      /Topic privacy: [^]*whole page on that\. Answer from the parts the question asks about, in a few points/,
    );
  });

  it("no longer reads magic queries: a topic decides, the query only searches", () => {
    for (const query of [
      "chat privacy",
      "Is this chat secure?",
      "trust the figures",
      "how is the math tested",
    ]) {
      const result = explainLedgr({ topic: "calculation", query });
      expect(result, query).not.toHaveProperty("chatSecurity");
      expect(result, query).not.toHaveProperty("figureChecks");
    }
    expect(
      explainLedgr({ topic: "calculation", query: "Social Security" }),
    ).not.toHaveProperty("chatSecurity");
  });

  it("takes a known topic and an optional query, and nothing else", () => {
    const { input } = explainLedgrTool;
    expect(explainLedgrTool.name).toBe("explain_ledgr");
    expect(input.safeParse({}).success).toBe(false);
    expect(input.safeParse({ topic: "taxes" }).success).toBe(false);
    expect(input.safeParse({ topic: "chat privacy" }).success).toBe(false);
    expect(input.safeParse({ topic: "privacy" }).success).toBe(true);
    expect(input.safeParse({ topic: "trust" }).success).toBe(true);
    expect(
      input.safeParse({ topic: "calculation", query: "inflation" }).success,
    ).toBe(true);
    expect(
      input.safeParse({ topic: "calculation", id: "SIM-09" }).success,
    ).toBe(false);
  });

  it("refuses an unknown topic when the model calls it", () => {
    expect(() =>
      explainLedgrTool.run({} as never, { topic: "everything" }),
    ).toThrow(/expected one of/);
  });

  it("never pairs a number with you or your, which the answer check reads as the household's", () => {
    const { calculations, methodology, security, figureChecks } = docs;
    const paired = partsOf([calculations, methodology, security, figureChecks])
      .flatMap((text) => text.split(SENTENCE_END))
      .filter((s) => SECOND_PERSON.test(s))
      .filter((s) => numberTokens(s).length > 0);
    // Known: a cited source's own title, kept as published.
    const title = /"Are you a Prodigious Accumulator of Wealth"/;
    expect(paired.filter((s) => !title.test(s))).toEqual([]);
  });
});
