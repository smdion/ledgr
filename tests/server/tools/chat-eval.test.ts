/**
 * The chat's eval set (chat-eval/cases.ts and everyday-cases.ts): for each question, the tools
 * that answer it send the facts the household's pages show, each figure with its meaning. No
 * model is called; chat-eval.live.test.ts asks the real one, opt-in.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { chatTools } from "@/server/tools";
import { at, EVAL_CASES, KNOWN_WRONG_ANSWER, rows } from "./chat-eval/cases";
import { ALL_CASES, EVERYDAY_CASES } from "./chat-eval/everyday-cases";
import { answerProblems } from "./chat-eval/grade";
import { openCase } from "./chat-eval/harness";
import { ALEX, RETURN_LATER } from "./chat-eval/households";
import { unexplainedFigures } from "./figure-meanings";

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

/** The case with this id. */
function named(id: string) {
  const found = ALL_CASES.find((c) => c.id === id);
  if (!found) throw new Error(`no eval case "${id}"`);
  return found;
}

/** The case's tools, run once each as the signed-in person, by name. */
async function ask(evalCase: (typeof EVAL_CASES)[number]) {
  const { ctx, page, cleanup } = await openCase(evalCase);
  cleanups.push(cleanup);
  const outcomes = await chatTools.run(
    ctx,
    evalCase.tools.map((name) => ({
      name,
      input: evalCase.toolInput?.[name] ?? {},
    })),
  );
  const answers: Record<string, unknown> = {};
  for (const [i, name] of evalCase.tools.entries()) {
    const outcome = outcomes[i];
    expect(outcome, name).toMatchObject({ ok: true });
    answers[name] = outcome?.ok ? outcome.content : undefined;
  }
  return { answers, page };
}

describe("chat eval: the tools send what the pages show", () => {
  it("names each question once", () => {
    const ids = ALL_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    // The early set on the plan's settings stays 15 to 20.
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(15);
    expect(EVAL_CASES.length).toBeLessThanOrEqual(20);
    // The 17 everyday questions and the two-balances follow-up.
    expect(EVERYDAY_CASES).toHaveLength(18);
  });

  it("an answer can repeat the question's figure, not make one up", () => {
    const { unsourced } = answerProblems(
      "I can't say whether a $5,000 trip fits; $750 is left.",
      [],
      named("vacation"),
    );
    expect(unsourced).toEqual(["$750"]);
  });

  for (const evalCase of ALL_CASES)
    it(
      `${evalCase.id}: ${evalCase.questions.at(-1)}`,
      { todo: evalCase.todo !== undefined, timeout: 120_000 },
      async () => {
        const evidence = await ask(evalCase);
        expect(unexplainedFigures(evidence.answers)).toEqual([]);
        await evalCase.facts(evidence);
      },
    );

  // The Projection carries the last row's rate forward, and so does the rate sent.
  it("a return table with no row the year after withdrawals start still sends that rate", async () => {
    const { ctx, db, cleanup } = await openCase(named("rates"));
    cleanups.push(cleanup);
    db.delete(schema.returnRateTable)
      .where(eq(schema.returnRateTable.age, ALEX.retiresAt + 1))
      .run();
    const [outcome] = await chatTools.run(ctx, [
      { name: "project_retirement", input: {} },
    ]);
    expect(outcome).toMatchObject({
      content: {
        settings: { returnRateInRetirement: { value: RETURN_LATER } },
      },
    });
  });

  it("the couple's 401(k) comes out of Alex's paycheck, as the Paycheck page shows", async () => {
    const { answers, page } = await ask(named("contribution-rate"));
    const [alex] = (await page.paycheck.computeSummary({})).people;
    const shown = alex?.paycheck?.preTaxDeductions ?? [];
    expect(shown.map((d) => d.amount)).toEqual([expect.any(Number)]);
    expect(shown[0]?.amount).toBeGreaterThan(0);
    const [sent] = rows(answers.paycheck, "people");
    expect(at(sent, "perCheck.preTaxDeductions")).toEqual(
      shown.map(({ name, amount }) => ({ name: { untrusted: name }, amount })),
    );
  });

  it("the accounts emptied are ones the household holds", async () => {
    const { answers } = await ask(named("rates"));
    // The household holds one 401(k).
    for (const row of rows(answers.project_retirement, "accountsEmptied"))
      expect(at(row, "category")).toBe("401k");
  });

  it("a budget that isn't set up says so and names its page", async () => {
    const { answers } = await ask(named("not-set-up"));
    expect(JSON.stringify(answers.budget)).toContain("Budget page");
    for (const tool of ["project_retirement", "coast_fire"])
      expect(JSON.stringify(answers[tool]), tool).toContain("Settings");
  });

  it("with no Simulation run, it doesn't call an unready Projection available", async () => {
    const { answers } = await ask(named("not-set-up"));
    expect(answers.project_retirement).toMatchObject({ ready: false });
    expect(JSON.stringify(answers.retirement_verdict)).not.toMatch(/available/);
  });

  it("the answer checks fail the known wrong answer", async () => {
    const evalCase = named(KNOWN_WRONG_ANSWER.caseId);
    const { answers } = await ask(evalCase);
    const problems = answerProblems(
      KNOWN_WRONG_ANSWER.answer,
      Object.values(answers),
      evalCase,
    );
    expect(problems.unsourced).toEqual(
      expect.arrayContaining(["$1,250,000", "$50,000", "3.5%", "8.1%"]),
    );
    expect(problems.form).toEqual(["Markdown heading", "Markdown bold"]);
    expect(problems.forbidden.length).toBeGreaterThan(0);
  });
});
