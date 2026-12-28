/**
 * The answer check wired to one question (src/server/chat/answer.ts): the cite context from
 * the envelopes the gate sent, one regeneration, the fixed answer, the cut-off note and a log
 * with no text or value.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { planYear } from "@/lib/utils/plan-year";
import { envelopeOf } from "@/server/readings/envelope";
import { ledgr } from "@/server/readings/ledgr-text";
import { gated, questionFigures } from "@/server/chat/gate";
import { checkAnswer } from "@/server/chat/cite";
import { citeContext, CUT_OFF_NOTE, questionCheck } from "@/server/chat/answer";

const log = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", async (original) => ({
  ...(await original<typeof import("@/lib/logger")>()),
  log,
}));
beforeEach(() => log.mockClear());

const meaning = (label: string) => ({ label, means: `${label}, explained.` });
const SPECS = {
  stop: { meaning: meaning("Stop year"), basis: "simulation" },
  balance: {
    meaning: meaning("Balance"),
    basis: "fixedReturns",
    dollars: { today: true },
    period: "at retirement",
  },
} as const;
const people = [
  { name: "Alex", birthYear: 1987 },
  { name: "Sam", birthYear: 1991 },
];

/** One question that called one reading: a Simulation stop year leads, a balance follows. */
function sentTable() {
  const envelope = envelopeOf(
    "sample",
    SPECS,
    { shownOn: { page: "Retirement", card: "Sample" } },
    (f) => {
      const stop = f.year("stop", planYear(2033, people));
      const balance = f.money("balance", 1240000);
      return {
        asOf: planYear(2026, people),
        pageSays: {
          template: ledgr(`Contributions could stop in {${stop}}`),
          figures: [stop],
        },
        answers: [
          { basis: "simulation", leads: true, figures: [stop] },
          { basis: "fixedReturns", leads: false, figures: [balance] },
        ],
      };
    },
  );
  const table = questionFigures();
  gated(envelope, table);
  return table;
}

const EXPLAIN = {
  topic: "calculation",
  basis: "general",
  rows: [{ id: "WD-1", authority: { rule: "the 4% rule", since: 1994 } }],
};

describe("citeContext", () => {
  it("renders a plan year with every age and an amount with its dollars", () => {
    const context = citeContext(sentTable(), [], []);
    expect(
      checkAnswer(
        "Contributions could stop in {f1}; at fixed returns {f2}.",
        context,
      ),
    ).toMatchObject({
      ok: true,
      text: "Contributions could stop in 2033 (Alex 46, Sam 42); at fixed returns $1,240,000.00 at retirement in today's dollars.",
    });
  });

  it("holds the reading's lead: its weaker answer can't come first", () => {
    const context = citeContext(sentTable(), [], []);
    expect(checkAnswer("At fixed returns, {f2}.", context)).toMatchObject({
      ok: false,
      failure: { rule: "leadFirst", keys: ["sample.balance"] },
    });
  });

  it("passes a number from any part of an explain result, never as the household's", () => {
    const context = citeContext(sentTable(), [], [EXPLAIN]);
    expect(checkAnswer("The 4% rule dates from 1994.", context).ok).toBe(true);
    expect(checkAnswer("Your plan draws 4% a year.", context)).toMatchObject({
      ok: false,
      failure: { rule: "unsourcedNumber" },
    });
  });

  it("passes a sent age in the model's words, and cites the plan's own year with its ages", () => {
    const context = citeContext(sentTable(), [], []);
    expect(checkAnswer("Then Alex would be 46.", context).ok).toBe(true);
    expect(checkAnswer("Starting in 2026.", context)).toMatchObject({
      ok: false,
      failure: { rule: "citePlanYear", keys: ["sample.asOf"] },
    });
  });

  it("reads a year with no person's age as a plain figure, not a plan year", () => {
    const table = questionFigures();
    const SPEC = {
      taxYear: { meaning: meaning("Tax year"), basis: "setting" },
    } as const;
    const where = { shownOn: { page: "Paycheck", card: "Sample" } };
    const envelope = envelopeOf("pay", SPEC, where, (f) => ({
      asOf: null,
      answers: [
        {
          basis: "setting",
          leads: true,
          figures: [f.year("taxYear", planYear(2026, []))],
        },
      ],
    }));
    gated(envelope, table);
    const context = citeContext(table, [], []);
    expect(checkAnswer("Under the 2026 tax year.", context).ok).toBe(true);
  });

  it("passes a number the household typed in the thread", () => {
    const context = citeContext(sentTable(), ["Can we spend $5,000?"], []);
    expect(checkAnswer("A $5,000 trip isn't a Ledgr figure.", context).ok).toBe(
      true,
    );
  });
});

describe("questionCheck", () => {
  const check = () => {
    const table = sentTable();
    return questionCheck(() => citeContext(table, [], []));
  };

  it("passes a checked answer, with the cut-off note when the model hit its cap", () => {
    expect(check().judge("It could stop in {f1}.", false)).toEqual({
      answer: "It could stop in 2033 (Alex 46, Sam 42).",
      outcome: "passed",
    });
    expect(check().judge("It could stop in {f1}", true)).toEqual({
      answer: `It could stop in 2033 (Alex 46, Sam 42)\n\n${CUT_OFF_NOTE}`,
      outcome: "passed",
    });
  });

  it("asks once for a new answer naming what failed, then gives the fixed answer", () => {
    const question = check();
    const first = question.judge("You'll have $2.1 million.", false);
    expect(first).toEqual({ retry: expect.stringContaining('"$2.1 million"') });
    expect(question.judge("Still $2.1 million.", false)).toEqual({
      answer:
        "I couldn't check my answer against Ledgr's figures, so here is what Ledgr shows:\n\nContributions could stop in 2033 (Alex 46, Sam 42) (Retirement, Sample)",
      outcome: "fallback",
    });
  });

  it("calls a second answer that passes regenerated", () => {
    const question = check();
    question.judge("About 12%.", false);
    expect(question.judge("It could stop in {f1}.", false)).toMatchObject({
      outcome: "regenerated",
    });
  });

  it("logs the attempt, the rule and figure keys, never the text or a value", () => {
    const question = check();
    question.judge("At fixed returns, {f2}. You'll have $2.1 million.", false);
    question.judge("It could stop in {f1}.", false);
    expect(log.mock.calls).toEqual([
      [
        "info",
        "chat_answer_check",
        {
          attempt: 1,
          passed: false,
          rule: "leadFirst",
          keys: ["sample.balance"],
        },
      ],
      ["info", "chat_answer_check", { attempt: 2, passed: true }],
    ]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/\d{4}|\$|fixed/);
  });

  it("streams what passes and takes it back once on the first failure", () => {
    const sent: string[] = [];
    const discard = vi.fn();
    const push = check().stream((text) => sent.push(text), discard);
    for (const piece of [
      "It could ",
      "stop in {f",
      "1}. ",
      "Or $9",
      "00. More text follows here.",
    ])
      push(piece);
    const shown = sent.join("");
    expect(shown).toMatch(/^It could stop in 2033 \(Alex 46, Sam 42\)\./);
    expect(shown).not.toMatch(/\$|9|More/);
    expect(discard).toHaveBeenCalledTimes(1);
  });
});
