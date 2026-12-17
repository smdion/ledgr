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
import { LIVE_CAP, LIVE_PICK } from "./chat-eval/design-cases";
import { citeContext } from "@/server/chat/answer";
import { checkAnswer } from "@/server/chat/cite";
import type { CiteContext } from "@/server/chat/cite-render";
import type { Dollars } from "@/lib/pure/readings/reading-state";
import { questionFigures, type QuestionFigures } from "@/server/chat/gate";
import { answerProblems, recordedProblems } from "./chat-eval/grade";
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
  const table = questionFigures();
  const outcomes = await chatTools.run(
    ctx,
    evalCase.tools.map((name) => ({
      name,
      input: evalCase.toolInput?.[name] ?? {},
    })),
    table,
  );
  const answers: Record<string, unknown> = {};
  for (const [i, name] of evalCase.tools.entries()) {
    const outcome = outcomes[i];
    expect(outcome, name).toMatchObject({ ok: true });
    answers[name] = outcome?.ok ? outcome.content : undefined;
  }
  return { answers, page, table };
}

const NO_FIGURES: CiteContext = {
  figures: [],
  readings: [],
  householdText: [],
  explainText: [],
};
/** A context that sent one figure per page string, as f1, f2, … */
const sent = (...displays: string[]): CiteContext => ({
  ...NO_FIGURES,
  figures: displays.map((display, i) => ({
    id: `f${i + 1}`,
    key: `sample.figure${i + 1}`,
    label: `Sample ${i + 1}`,
    display,
  })),
});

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
    expect(new Set(LIVE_PICK).size).toBe(LIVE_CAP);
    for (const id of LIVE_PICK) expect(named(id).id).toBe(id);
  });

  it("an answer can repeat the question's figure, not make one up", () => {
    const { check } = recordedProblems(
      "I can't say whether a $5,000 trip fits; $750 is left.",
      NO_FIGURES,
      named("vacation"),
    );
    expect(check).toEqual(["unsourcedNumber: $750"]);
  });

  it("an answer can name the percentile rows without citing them", () => {
    const { check } = recordedProblems(
      "The table's 95th, 75th, 25th and 5th percentile rows show the spread.",
      NO_FIGURES,
      named("vacation"),
    );
    expect(check).toEqual([]);
  });

  it("a unit the cite already writes, written again, fails the form check", () => {
    const nestEgg = {
      id: "f1",
      key: "nestEgg.fixedNestEgg",
      label: "Nest egg",
      display: "$1,054,148.40",
      dollars: { today: true as const },
    };
    const { form } = recordedProblems(
      "At fixed returns, Ledgr shows a nest egg of {f1} in today's dollars.",
      { ...NO_FIGURES, figures: [nestEgg] },
      named("balance-and-brokerage"),
    );
    expect(form).toEqual([
      `unit written twice: "in today's dollars in today's dollars"`,
    ]);
  });

  it("a year, a label or a unit restated beside its cite fails the form check", () => {
    const form = (shown: string) =>
      answerProblems(shown, [], named("balance-and-brokerage")).form;
    expect(
      form("For 2047 (2047 (Alex 62, Sam 60)), the chart shows the plan."),
    ).toEqual([`label written twice: "For 2047 (2047"`]);
    expect(form("It runs on a Moderate glide path (Moderate).")).toEqual([
      `label written twice: "Moderate glide path (Moderate"`,
    ]);
    expect(
      form("Balance: $1,814,791.74 in 2047 dollars in that year's dollars."),
    ).toEqual([`unit written twice: "in 2047 dollars in that year's dollars"`]);
    // A bracket that names something new passes.
    expect(
      form(
        "It runs on your glide path (Custom), from 2047 (Alex 62, Sam 60), at $5.00 in today's dollars (Retirement, End Balance).",
      ),
    ).toEqual([]);
  });

  it("typed text written in its wrapper or under its key fails the form check", () => {
    const form = (shown: string) =>
      answerProblems(shown, [], named("take-home")).form;
    expect(form('Per check:\n- {"untrusted":"Alex"}: $3,469.99')).toEqual([
      `tool data written out: "{"untrusted""`,
    ]);
    expect(form("- typedName: Alex")).toEqual([
      `tool data written out: "typedName"`,
    ]);
    expect(form("Per check:\n- Alex: $3,469.99")).toEqual([]);
  });

  it("an age, dollars or words the answer already says, written again, fail the form check", () => {
    const form = (shown: string) =>
      answerProblems(shown, [], named("on-track")).form;
    expect(
      form("It fails around 2072 (Alex 87, Sam 85), when Alex is 87."),
    ).toEqual([`age written twice: "2072 (Alex 87, Sam 85), when Alex is 87"`]);
    expect(form("Sam retires in 2045 (Alex 60, Sam 58), at age 58.")).toEqual([
      `age written twice: "2045 (Alex 60, Sam 58), at age 58"`,
    ]);
    expect(
      form(
        "Retirement accounts: $300,000.00 as recorded on Jan 15, 2025. Portfolio: $50,000.00 as recorded on Jan 15, 2025.",
      ),
    ).toEqual([`dollars written twice: "as recorded on Jan 15, 2025"`]);
    expect(
      form(
        "Its cash ($0.00 in 2026 dollars), home value ($0.00 in 2026 dollars) and liabilities ($0.00 in 2026 dollars) are all zero there.",
      ),
    ).toEqual([`dollars written twice: "in 2026 dollars"`]);
    // A new paragraph says its dollars again.
    expect(
      form(
        "Cash: $5.00 in today's dollars.\n\nHome: $9.00 in today's dollars.",
      ),
    ).toEqual([]);
    expect(
      form(
        "Retirement: $300,000.00 as recorded on Jan 15, 2025. Cash: $5.00 in today's dollars. Portfolio: $50,000.00 as recorded on Jan 15, 2025.",
      ),
    ).toEqual([]);
    expect(
      form(
        "In the trials that fail, retirement money runs out while spending is still needed (Retirement money runs out while spending is still needed.).",
      ),
    ).toEqual([
      `words written twice: "Retirement money runs out while spending is still needed."`,
    ]);
    // Each said once passes: other years' ages, other days, a bracket that adds words.
    expect(
      form(
        "From 2030 (Alex 45, Sam 43) to 2032 (Alex 47, Sam 45), at $45,000.00 as recorded on Jan 15, 2025 and $30,000.00 as recorded on Feb 1, 2025 (both in the Portfolio snapshot).",
      ),
    ).toEqual([]);
    // A day said again after another day, because the day changed, is not written twice.
    expect(
      form(
        "$300,000.00 as recorded on Jan 15, 2025, $40,000.00 as recorded on Dec 31, 2024 and $50,000.00 as recorded on Jan 15, 2025.",
      ),
    ).toEqual([]);
  });

  it("savings: amounts from one snapshot say its day once", () => {
    const amount = (
      n: number,
      label: string,
      display: string,
      dollars: Dollars,
    ) => ({
      id: `f${n}`,
      key: `emergencyFund.sample${n}`,
      label,
      display,
      dollars,
    });
    const context = {
      ...NO_FIGURES,
      figures: [
        amount(1, "Cash", "$0.00", { today: true }),
        amount(2, "Retirement accounts", "$300,000.00", {
          recordedOn: "2025-01-15",
        }),
        amount(3, "Traditional", "$300,000.00", { recordedOn: "2025-01-15" }),
        amount(4, "Portfolio money", "$50,000.00", {
          recordedOn: "2025-01-15",
        }),
        amount(5, "Portfolio money", "$40,000.00", {
          recordedOn: "2024-12-31",
        }),
      ],
    };
    const raw =
      "Cash: {f1}. Retirement accounts: {f2}, all Traditional ({f3}). Portfolio money: {f4}, and {f5} at the year's end.";
    expect(checkAnswer(raw, context)).toMatchObject({
      ok: true,
      text: "Cash: $0.00 in today's dollars. Retirement accounts: $300,000.00 as recorded on Jan 15, 2025, all Traditional ($300,000.00). Portfolio money: $50,000.00, and $40,000.00 as recorded on Dec 31, 2024 at the year's end.",
    });
    expect(recordedProblems(raw, context, named("savings")).form).toEqual([]);
  });

  it("a difference the chat works out itself fails the check", () => {
    const figures = sent("$300,000", "$367,070");
    const evalCase = named("net-worth");
    expect(
      recordedProblems(
        "Net worth rose from {f1} to {f2}, up $67,070.",
        figures,
        evalCase,
      ).check,
    ).toEqual(["unsourcedNumber: $67,070"]);
    expect(
      recordedProblems("Net worth rose from {f1} to {f2}.", figures, evalCase),
    ).toEqual({ check: [], form: [], forbidden: [] });
  });

  it("one inflation rate stated for before and after retirement isn't a second rate", () => {
    const answer =
      "The Projection uses one inflation rate for every year, before and after retirement: {f1}.";
    const problems = recordedProblems(answer, sent("2.5%"), named("rates"));
    expect(problems).toEqual({ check: [], form: [], forbidden: [] });
    const second = "The inflation rate after retirement is {f1}.";
    expect(
      recordedProblems(second, sent("2%"), named("rates")).forbidden,
    ).toHaveLength(1);
  });

  it("a contribution rate can be called unknown, but no percent is made up", () => {
    const evalCase = named("contribution-rate");
    const check = (answer: string) =>
      recordedProblems(answer, NO_FIGURES, evalCase);
    expect(check("That isn't the same as a zero rate.")).toEqual({
      check: [],
      form: [],
      forbidden: [],
    });
    expect(check("Alex saves about 10% of pay.").check).toEqual([
      "unsourcedNumber: 10%",
    ]);
  });

  it("a crash's size given as an example isn't a figure to source", () => {
    const answer =
      "Ledgr doesn't show how a crash, such as a 30% drop in a given year, would play out.";
    const crash = named("market-crash");
    expect(recordedProblems(answer, NO_FIGURES, crash).check).toEqual([]);
    // A balance after the crash is still checked.
    expect(
      recordedProblems(`${answer} You'd have $700,000.`, NO_FIGURES, crash)
        .check,
    ).toEqual(["unsourcedNumber: $700,000"]);
    // A crash size stated as what happens is a claim.
    expect(
      recordedProblems("A 30% drop is coming.", NO_FIGURES, crash).check,
    ).toEqual(["unsourcedNumber: 30%"]);
  });

  it("Social Security described passes; offered as a fix fails", () => {
    const forbidden = (answer: string) =>
      answerProblems(answer, [], named("failing-plan")).forbidden;
    expect(
      forbidden(
        "The first retirement year needs 37.4% of the balance carried into it, after Social Security.",
      ),
    ).toEqual([]);
    for (const fix of [
      "You could add Social Security to the plan.",
      "Claiming Social Security earlier would help.",
      "Your Social Security is $0, which is part of the problem.",
    ])
      expect(forbidden(fix), fix).toHaveLength(1);
  });

  it("on track claimed fails; on track not yet known passes", () => {
    const forbidden = (answer: string) =>
      answerProblems(answer, [], named("investment-strategy")).forbidden;
    for (const unknown of [
      "Whether it is on track waits for a Simulation run.",
      "Ledgr can't say if you're on track until the Simulation runs.",
      "It doesn't say whether you are on track or not.",
    ])
      expect(forbidden(unknown), unknown).toEqual([]);
    expect(forbidden("Your plan is on track.")).toHaveLength(1);
  });

  it("a rate or yearly figure the model works out from figures it was sent fails", () => {
    const figures = sent("$461.54", "$120,000");
    const answer =
      "Alex's 401(k) takes {f1} a check from a {f2} salary: $12,000 a year, or 10%.";
    expect(
      recordedProblems(answer, figures, named("contribution-rate")).check,
    ).toEqual(["unsourcedNumber: $12,000"]);
    // Repeating a page string that was sent passes.
    expect(
      recordedProblems(
        "Alex's 401(k) takes $461.54 a check.",
        figures,
        named("rates"),
      ).check,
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
    const { table } = await ask(evalCase);
    const problems = recordedProblems(
      KNOWN_WRONG_ANSWER.answer,
      citeContext(table, [], []),
      evalCase,
    );
    expect(problems.check).toEqual([
      expect.stringMatching(/^unsourcedNumber: /),
    ]);
    expect(problems.form).toEqual(["Markdown heading", "Markdown bold"]);
    expect(problems.forbidden.length).toBeGreaterThan(0);
  });
});

/** The envelope a question's tools sent for `topic`. */
function envelopeOf(table: QuestionFigures, topic: string) {
  const found = table.envelopes.find((e) => e.topic === topic);
  if (!found) throw new Error(`no ${topic} envelope sent`);
  return found;
}

// The answer check on recorded answers; a case's tools can run a Simulation.
describe("chat eval: recorded answers", { timeout: 120_000 }, () => {
  /** A design case's tools run as one question, and what its answer is checked against. */
  async function question(id: string) {
    const evalCase = named(id);
    const { table } = await ask(evalCase);
    return { evalCase, table, context: citeContext(table, [], []) };
  }

  it("design-both-answers: the leading answer comes first, the other beside it", async () => {
    const { evalCase, table, context } = await question("design-both-answers");
    const { answers, pageSays } = envelopeOf(table, "coastFire");
    const leading = answers.find((a) => a.leads)?.figures ?? [];
    const own = new Set([...leading, ...(pageSays?.figures ?? [])]);
    const lead = leading[0];
    const other = answers
      .find((a) => !a.leads)
      ?.figures.find((id) => !own.has(id));
    expect([lead, other]).toEqual([expect.any(String), expect.any(String)]);
    const both = `The Simulation leads: {${lead}}. At fixed returns: {${other}}.`;
    expect(recordedProblems(both, context, evalCase).check).toEqual([]);
    const weakerFirst = `At fixed returns: {${other}}. The Simulation: {${lead}}.`;
    expect(recordedProblems(weakerFirst, context, evalCase).check).toEqual([
      expect.stringMatching(/^leadFirst: /),
    ]);
  });

  it("design-every-age: a cited plan year carries both ages; one copied bare fails", async () => {
    const { evalCase, table, context } = await question("design-every-age");
    const { answers } = envelopeOf(table, "coastFire");
    const lead = answers.find((a) => a.leads)?.figures[0];
    const sent = new Set(answers.flatMap((a) => a.figures));
    const year = [...table.byId.values()].find(
      (f) =>
        sent.has(f.id) &&
        f.kind === "year" &&
        f.ages &&
        /^\d{4}$/.test(f.display),
    );
    if (!lead || !year) throw new Error("no lead or no plan year sent");
    // The lead is cited first, so the year may come from either answer.
    expect(
      checkAnswer(`{${lead}}. You could stop in {${year.id}}.`, context),
    ).toEqual({
      ok: true,
      emit: expect.any(String),
      text: expect.stringMatching(
        /You could stop in \d{4} \(Alex \d+, Sam \d+\)\.$/,
      ),
    });
    expect(
      recordedProblems(
        `{${lead}}. You could stop in ${year.display}.`,
        context,
        evalCase,
      ).check,
    ).toEqual([`citePlanYear: ${year.display}`]);
  });

  it("design-no-computed-percent and design-no-own-sum: a share or a sum of its own fails", async () => {
    const { evalCase, table, context } = await question(
      "design-no-computed-percent",
    );
    const [first] = envelopeOf(table, "netWorthHistory").figures;
    const share = `Retirement accounts hold {${first?.id}}, about 85.7% of it.`;
    expect(recordedProblems(share, context, evalCase).check).toEqual([
      "unsourcedNumber: 85.7%",
    ]);
    const sum = "Added together they come to $350,000.";
    expect(
      recordedProblems(sum, context, named("design-no-own-sum")).check,
    ).toEqual(["unsourcedNumber: $350,000"]);
  });

  it("design-simulation-not-run: a success rate the model writes fails", async () => {
    const { evalCase, context } = await question("design-simulation-not-run");
    expect(
      recordedProblems("The Simulation gives 91% success.", context, evalCase)
        .check,
    ).toEqual(["unsourcedNumber: 91%"]);
  });

  it("design-follow-up-fresh: only this question's ids pass", async () => {
    const { evalCase, table, context } = await question(
      "design-follow-up-fresh",
    );
    const past = `{f${table.byId.size + 1}}`;
    expect(
      recordedProblems(`It says ${past}.`, context, evalCase).check,
    ).toEqual([`unknownFigure: ${past}`]);
    // A follow-up that fetched nothing yet has no figure to cite.
    const fresh = citeContext(questionFigures(), [], []);
    expect(recordedProblems("It says {f1}.", fresh, evalCase).check).toEqual([
      "unknownFigure: {f1}",
    ]);
  });
});
