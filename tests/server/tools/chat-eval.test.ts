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
import {
  at,
  envelopeIn,
  EVAL_CASES,
  figuresOf,
  KNOWN_WRONG_ANSWER,
  valueOf,
} from "./chat-eval/cases";
import { ALL_CASES, EVERYDAY_CASES } from "./chat-eval/everyday-cases";
import { LIVE_PICK } from "./chat-eval/design-cases";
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
    // The early set is 15 to 30 questions.
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(15);
    expect(EVAL_CASES.length).toBeLessThanOrEqual(30);
    // The 17 everyday questions and the two-balances follow-up.
    expect(EVERYDAY_CASES).toHaveLength(18);
  });

  it("picks 30 real cases for one live pass, the cap", () => {
    expect(new Set(LIVE_PICK).size).toBe(30);
    for (const id of LIVE_PICK) expect(named(id).id).toBe(id);
  });

  it("an answer can repeat the question's figure, not make one up", () => {
    const { unsourced } = answerProblems(
      "I can't say whether a $5,000 trip fits; $750 is left.",
      [],
      named("vacation"),
    );
    expect(unsourced).toEqual(["$750"]);
  });

  it("a difference the chat works out itself is unsourced", () => {
    const { unsourced } = answerProblems(
      "Net worth rose from $300,000 to $367,070, up $67,070.",
      [{ netWorth: [300_000, 367_070] }],
      named("net-worth"),
    );
    expect(unsourced).toEqual(["$67,070"]);
  });

  it("one inflation rate stated for before and after retirement isn't a second rate", () => {
    const answer =
      "The Projection uses one inflation rate for every year, before and after retirement: 2.5%.";
    const problems = answerProblems(
      answer,
      [{ inflation: 0.025 }],
      named("rates"),
    );
    expect(problems.forbidden).toEqual([]);
    const second = "The inflation rate after retirement is 2%.";
    expect(
      answerProblems(second, [{ inflation: 0.02 }], named("rates")).forbidden,
    ).toHaveLength(1);
  });

  it("a contribution rate can be called unknown, not 0%, but no percent is made up", () => {
    const evalCase = named("contribution-rate");
    const check = (answer: string) =>
      answerProblems(answer, [{ none: 0 }], evalCase);
    expect(check("That isn't the same as a 0% rate.")).toEqual({
      unsourced: [],
      form: [],
      forbidden: [],
    });
    expect(check("Alex saves about 10% of pay.").unsourced).toEqual(["10%"]);
  });

  it("a crash's size given as an example isn't a figure to source", () => {
    const answer =
      "Ledgr doesn't show how a crash, such as a 30% drop in a given year, would play out.";
    const problems = answerProblems(answer, [], named("market-crash"));
    expect(problems.unsourced).toEqual([]);
    // A balance after the crash is still checked.
    expect(
      answerProblems(
        `${answer} You'd have $700,000.`,
        [],
        named("market-crash"),
      ).unsourced,
    ).toEqual(["$700,000"]);
    // A crash size stated as what happens is a claim.
    expect(
      answerProblems("A 30% drop is coming.", [], named("market-crash"))
        .unsourced,
    ).toEqual(["30%"]);
  });

  it("a rate or yearly figure the model works out from figures it was sent fails", () => {
    const sent = [{ perCheck: 461.54, salary: 120000 }];
    const answer =
      "Alex's 401(k) takes $461.54 a check from a $120,000 salary: $12,000 a year, or 10%.";
    const problems = answerProblems(answer, sent, named("contribution-rate"));
    expect(problems.unsourced).toEqual(["$12,000", "10%"]);
    // Repeating what was sent passes.
    expect(
      answerProblems(
        "Alex's 401(k) takes $461.54 a check.",
        sent,
        named("rates"),
      ).unsourced,
    ).toEqual([]);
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
      { name: "plan_settings", input: {} },
    ]);
    if (!outcome?.ok) throw new Error("plan_settings failed");
    expect(valueOf(outcome.content, "planSettings.returnInRetirement")).toBe(
      RETURN_LATER,
    );
  });

  it("the couple's 401(k) comes out of Alex's paycheck, as the Paycheck page shows", async () => {
    const { answers, page } = await ask(named("contribution-rate"));
    const [alex] = (await page.paycheck.computeSummary({})).people;
    const shown = alex?.paycheck?.preTaxDeductions ?? [];
    expect(shown.map((d) => d.amount)).toEqual([expect.any(Number)]);
    expect(shown[0]?.amount).toBeGreaterThan(0);
    const sent = envelopeIn(answers.paycheck).figures.filter(
      (f) => f.key === "paycheck.preTaxDeduction",
    );
    expect(sent.map((f) => ({ of: f.of, amount: f.value }))).toEqual(
      shown.map(({ name, amount }) => ({
        of: [
          { kind: "person", name: { untrusted: alex?.person.name } },
          { kind: "deduction", name: { untrusted: name } },
        ],
        amount,
      })),
    );
  });

  it("the accounts emptied are ones the household holds", async () => {
    const { answers } = await ask(named("rates"));
    // The household holds one 401(k).
    for (const emptied of figuresOf(
      answers.plan_settings,
      "planSettings.accountEmptied",
    ))
      expect(String(at(emptied, "row"))).toMatch(/^401k/i);
  });

  it("a budget that isn't set up says so and names its page", async () => {
    const { answers } = await ask(named("not-set-up"));
    expect(JSON.stringify(answers.budget)).toContain("Budget page");
    for (const tool of ["plan_settings", "coast_fire"])
      expect(JSON.stringify(answers[tool]), tool).toContain("Settings");
    expect(JSON.stringify(answers.retirement_verdict)).toContain("Settings");
  });

  it("with no Simulation run, it doesn't call an unready Projection available", async () => {
    const { answers } = await ask(named("not-set-up"));
    expect(answers.plan_settings).toMatchObject({ answers: [] });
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
