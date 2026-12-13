/** explain_calculation (src/server/tools/explain-calculation.ts): the
 *  register's rows, Methodology text and unmodelled rules for an id or a
 *  term, read from the generated docs extract. */
import { describe, it, expect } from "vitest";
import docs from "@/server/tools/generated/chat-docs.json";
import { CALCULATION_ALIASES } from "@/server/tools/explain-aliases";
import {
  explainCalculation,
  explainCalculationTool,
} from "@/server/tools/explain-calculation";

const ids = new Set(docs.calculations.rows.map((row) => row.id));

function found(given: { id?: string; query?: string }) {
  const result = explainCalculation(given);
  if ("chatSecurity" in result) throw new Error("got the security page");
  if ("figureChecks" in result) throw new Error("got the figure checks page");
  if (!result.found) throw new Error(`nothing found for ${result.tried}`);
  return result;
}

describe("explain_calculation", () => {
  it("maps every alias to rows the register holds", () => {
    for (const [phrase, rows] of Object.entries(CALCULATION_ALIASES)) {
      expect(phrase, phrase).toBe(phrase.toLowerCase());
      for (const id of rows) expect(ids, `${phrase} → ${id}`).toContain(id);
    }
  });

  it("gives an id's row with its authority, status and known gaps", () => {
    const result = found({ id: "SIM-09" });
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
      const [row] = found({ id }).rows;
      expect(row?.tests, id).toBe(
        docs.calculations.rows.find((r) => r.id === id)?.tests,
      );
      expect(row?.tests, id).toMatch(/\.$/);
    }
    expect(found({ id: "TAX-04" }).rows[0]?.tests).toMatch(
      /^\d+ test cases worked out by hand pass\.$/,
    );
    expect(explainCalculationTool.description).not.toMatch(/\bregister\b/i);
  });

  it("finds a term's rows through its alias first, three at most", () => {
    const result = found({ query: "How is the Spending raise used?" });
    expect(result.rows.map((row) => row.id).slice(0, 2)).toEqual([
      "WDR-07",
      "ENG-09",
    ]);
    expect(result.rows.length).toBeLessThanOrEqual(3);
  });

  it("names a rule Ledgr doesn't model", () => {
    const result = found({ query: "state income tax" });
    expect(result.rulesLedgrDoesNotModel?.rows).toContainEqual(
      expect.objectContaining({ rule: "State and local tax" }),
    );
  });

  it("sends at most two Methodology excerpts, each within the cap", () => {
    const result = found({ query: "guardrails spending strategy" });
    expect(result.methodology.length).toBeGreaterThan(0);
    expect(result.methodology.length).toBeLessThanOrEqual(2);
    for (const excerpt of result.methodology)
      expect(excerpt.text.length).toBeLessThanOrEqual(1500);
  });

  it("finds a term only the Methodology text covers", () => {
    const result = found({ query: "interpolation" });
    expect(result.rows).toEqual([]);
    expect(result.rulesLedgrDoesNotModel).toBeUndefined();
    expect(result.methodology.length).toBeGreaterThan(0);
  });

  it("says what it tried when nothing matches", () => {
    expect(explainCalculation({ query: "zzqx" })).toEqual({
      found: false,
      tried: "zzqx",
      hint: expect.any(String),
    });
    expect(explainCalculation({ id: "ENG-999" })).toMatchObject({
      found: false,
    });
  });

  it("answers a privacy question with the whole security page", () => {
    for (const query of [
      "chat privacy",
      "Is this chat secure?",
      "what is sent to Anthropic",
      "is the API key encrypted",
    ]) {
      const result = explainCalculation({ query });
      expect(result, query).toMatchObject({
        found: true,
        chatSecurity: docs.security,
      });
      expect(result, query).not.toHaveProperty("rows");
    }
    const text = JSON.stringify(docs.security);
    expect(text).toContain("does not anonymize");
    expect(text).toContain("error log records");
    expect(text).toContain("A restore by anyone else keeps today");
  });

  it("answers whether to trust the figures with the whole figure checks page", () => {
    for (const query of [
      "trust the figures",
      "Why should I trust the numbers in the projection?",
      "how is the math tested",
      "is the Simulation accurate",
      "Can I trust the calculations?",
    ]) {
      const result = explainCalculation({ query });
      expect(result, query).toMatchObject({
        found: true,
        figureChecks: docs.figureChecks,
      });
      expect(result, query).not.toHaveProperty("rows");
    }
    for (const query of [
      "stress testing",
      "means-tested benefits",
      "trust account",
      "revocable trust",
      "is the RMD figure accurate",
    ])
      expect(explainCalculation({ query }), query).not.toHaveProperty(
        "figureChecks",
      );
    const text = JSON.stringify(docs.figureChecks);
    expect(text).toContain("worked out by hand from it, not by running Ledgr");
    expect(text).toContain("not that the code follows it");
    expect(text).toContain("known to fail today");
    expect(text).toContain("A mistake in the code can pass such a test");
    expect(text).toContain("so no figure is a promise");
  });

  it("keeps Social Security and the SECURE Act to the register", () => {
    for (const query of ["Social Security", "SECURE 2.0 catch-up"])
      expect(explainCalculation({ query }), query).not.toHaveProperty(
        "chatSecurity",
      );
  });

  it("takes exactly one of id or query", () => {
    const { input } = explainCalculationTool;
    expect(input.safeParse({}).success).toBe(false);
    expect(input.safeParse({ id: "SIM-09", query: "rate" }).success).toBe(
      false,
    );
    expect(input.safeParse({ id: "sim 9" }).success).toBe(false);
    expect(input.safeParse({ query: "inflation" }).success).toBe(true);
  });
});
