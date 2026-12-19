/** The chat's answer renderer and check (src/server/chat/cite.ts, cite-render.ts,
 *  cite-scan.ts): cites rendered as the pages write them, and every number the model
 *  writes itself judged, whole or streamed. Names and amounts are made up. */
import { describe, it, expect } from "vitest";
import type { Dollars } from "@/lib/pure/readings/reading-state";
import { planYear } from "@/lib/utils/plan-year";
import {
  checkAnswer,
  createAnswerCheck,
  failureForLog,
  regenerateNote,
  type FinalStep,
} from "@/server/chat/cite";
import { fallbackAnswer } from "@/server/chat/cite-fallback";
import { citedIds, type CiteContext } from "@/server/chat/cite-render";

const PEOPLE = [
  { name: "Alex", birthYear: 1987 },
  { name: "Sam", birthYear: 1991 },
];

const MONEY = { display: "$52,000", dollars: { today: true as const } };

const CONTEXT: CiteContext = {
  figures: [
    {
      id: "f1",
      key: "netWorth.total",
      label: "Net worth",
      display: "$1,240,000",
      short: "$1.2 million",
      dollars: { today: true },
    },
    {
      id: "f2",
      key: "coastFire.fixedReturns.stopYear",
      label: "Stop year",
      display: "today",
      planYear: planYear(2026, PEOPLE),
    },
    {
      id: "f3",
      key: "coastFire.simulation.stopYear",
      label: "Stop year",
      display: "2033",
      planYear: planYear(2033, PEOPLE),
    },
    { id: "f4", key: "savings.rate", label: "Savings rate", display: "18%" },
    {
      id: "f5",
      key: "simulation.successRate",
      label: "Success rate",
      display: "65%",
    },
    { id: "f6", key: "accounts.count", label: "Accounts", display: "12" },
    {
      id: "f7",
      key: "spending.yearly",
      label: "Spending",
      display: "$61,000",
      dollars: { yearOf: 2033 },
    },
  ],
  readings: [
    {
      reading: "coastFire",
      answers: [
        { basis: "simulation", leads: true, figures: ["f3"] },
        { basis: "fixedReturns", leads: false, figures: ["f2"] },
      ],
      pageSays: {
        template: "Contributions could stop in {f3}.",
        figures: ["f3"],
      },
      shownOn: { page: "Retirement", card: "Coast FIRE" },
    },
  ],
  householdText: [
    "Can we afford a $5,000 trip in 2030? We spend about five thousand a month.",
  ],
  explainText: ["The 2026 401(k) limit is $24,500 for each person."],
};

const check = (answer: string, context = CONTEXT) =>
  checkAnswer(answer, context);
const text = (step: FinalStep) =>
  step.ok ? step.text : `FAILED ${step.failure.rule}`;
const rule = (step: FinalStep) => (step.ok ? "passed" : step.failure.rule);

describe("rendering", () => {
  it("writes an amount's dollars once per run of amounts that share them", () => {
    expect(text(check("You have {f1}. Again, {f1}."))).toBe(
      "You have $1,240,000 in today's dollars. Again, $1,240,000.",
    );
    expect(text(check("Spending is {f7}."))).toBe(
      "Spending is $61,000 in 2033 dollars.",
    );
    const year = (n: number, display: string) => ({
      id: `f${n}`,
      key: "trends.row",
      label: `Row ${n}`,
      display,
      dollars: { yearOf: 2026 },
    });
    const row: CiteContext = {
      ...CONTEXT,
      figures: [...CONTEXT.figures, year(40, "$0.00"), year(41, "$5.00")],
    };
    expect(text(check("Its cash ({f40}) and home value ({f41}).", row))).toBe(
      "Its cash ($0.00 in 2026 dollars) and home value ($5.00).",
    );
    // Other dollars between, or a new paragraph, say them again.
    expect(text(check("{f40}, {f1}, {f41}.\n\nThen {f40}.", row))).toBe(
      "$0.00 in 2026 dollars, $1,240,000 in today's dollars, $5.00 in 2026 dollars.\n\nThen $0.00 in 2026 dollars.",
    );
    // A list's lines are one run.
    expect(text(check("- Cash: {f40}\n- Home: {f41}", row))).toBe(
      "- Cash: $0.00 in 2026 dollars\n- Home: $5.00",
    );
  });

  it("writes the page's rounding for {fN:short}", () => {
    expect(text(check("About {f1:short}."))).toBe(
      "About $1.2 million in today's dollars.",
    );
  });

  it("writes every person's age on a plan year's first mention", () => {
    expect(text(check("Stop in {f3}. Yes, {f3}."))).toBe(
      "Stop in 2033 (Alex 46, Sam 42). Yes, 2033.",
    );
    expect(
      text(check("The Simulation says {f3}; fixed returns say {f2}.")),
    ).toBe(
      "The Simulation says 2033 (Alex 46, Sam 42); fixed returns say today, 2026 (Alex 39, Sam 35).",
    );
  });

  describe("a snapshot's day", () => {
    const amount = (n: number, display: string, recordedOn: string) => ({
      id: `f${n}`,
      key: "savings.balance",
      label: "Balance",
      display,
      dollars: { recordedOn },
    });
    const days: CiteContext = {
      ...CONTEXT,
      figures: [
        ...CONTEXT.figures,
        amount(30, "$100", "2025-01-15"),
        amount(31, "$200", "2025-01-15"),
        amount(32, "$300", "2024-12-31"),
        amount(33, "$400", "2025-01-15"),
      ],
    };

    it("is written at the first amount only when the amounts share it", () => {
      expect(text(check("{f30}, then {f31}.", days))).toBe(
        "$100 as recorded on Jan 15, 2025, then $200.",
      );
    });

    it("is written again at an amount from another day", () => {
      expect(text(check("{f30}, then {f32}.", days))).toBe(
        "$100 as recorded on Jan 15, 2025, then $300 as recorded on Dec 31, 2024.",
      );
    });

    it("is written again after an amount that writes its own basis", () => {
      expect(text(check("{f30}, {f1}, {f31}.", days))).toBe(
        "$100 as recorded on Jan 15, 2025, $1,240,000 in today's dollars, $200 as recorded on Jan 15, 2025.",
      );
      expect(text(check("{f30}, {f7}, {f31}.", days))).toBe(
        "$100 as recorded on Jan 15, 2025, $61,000 in 2033 dollars, $200 as recorded on Jan 15, 2025.",
      );
    });

    it("is written again after a repeat that says its own dollars", () => {
      expect(text(check("{f1}, {f30}, {f1}, {f31}.", days))).toBe(
        "$1,240,000 in today's dollars, $100 as recorded on Jan 15, 2025, $1,240,000 in today's dollars, $200 as recorded on Jan 15, 2025.",
      );
    });

    it("follows the day last written when the days alternate", () => {
      expect(text(check("{f30}, {f31}, {f32}, {f33}, {f31}.", days))).toBe(
        "$100 as recorded on Jan 15, 2025, $200, $300 as recorded on Dec 31, 2024, $400 as recorded on Jan 15, 2025, $200.",
      );
    });
  });

  describe("a snapshot amount cited again", () => {
    it("says its day again when the day just written is another", () => {
      const amount = (n: number, display: string, recordedOn: string) => ({
        id: `f${n}`,
        key: "savings.balance",
        label: "Balance",
        display,
        dollars: { recordedOn },
      });
      const context: CiteContext = {
        ...CONTEXT,
        figures: [
          ...CONTEXT.figures,
          amount(30, "$300", "2024-12-31"),
          amount(31, "$400", "2025-01-15"),
        ],
      };
      expect(text(check("{f30}, {f31}, {f30}, {f30}.", context))).toBe(
        "$300 as recorded on Dec 31, 2024, $400 as recorded on Jan 15, 2025, $300 as recorded on Dec 31, 2024, $300.",
      );
    });
  });

  describe("a person's age in a plan year", () => {
    const age = (n: number, person: string, years: number) => ({
      id: `f${n}`,
      key: "year.age",
      label: "Age that year",
      display: String(years),
      of: [person],
      age: { year: 2033, person },
    });
    const ages: CiteContext = {
      ...CONTEXT,
      figures: [...CONTEXT.figures, age(20, "Alex", 46), age(21, "Sam", 42)],
    };

    it("writes an age once when it is cited before its year", () => {
      expect(text(check("Alex is {f20} in {f3}.", ages))).toBe(
        "Alex is 46 in 2033 (Sam 42).",
      );
    });

    it("leaves a year bare when every age is cited before it", () => {
      expect(text(check("Alex is {f20} and Sam {f21} in {f3}.", ages))).toBe(
        "Alex is 46 and Sam 42 in 2033.",
      );
    });

    it("keeps the other people's ages on the year, and each cite writes its own age", () => {
      expect(text(check("Sam is {f21}; {f3}; later {f3}.", ages))).toBe(
        "Sam is 42; 2033 (Alex 46); later 2033.",
      );
    });

    it("leaves off the year an age cited after it in the same sentence", () => {
      expect(text(check("In {f3}, Alex is {f20}.", ages))).toBe(
        "In 2033 (Sam 42), Alex is 46.",
      );
    });

    it("leaves off each person's age that is cited later in the sentence", () => {
      expect(
        text(check("In {f3}, Alex is {f20} and Sam is {f21}.", ages)),
      ).toBe("In 2033, Alex is 46 and Sam is 42.");
      expect(text(check("In {f3}, Sam is {f21}.\nAlex is {f20}.", ages))).toBe(
        "In 2033 (Alex 46), Sam is 42.\nAlex is 46.",
      );
    });

    it("keeps the ages on the year when the age is cited in the next sentence", () => {
      expect(text(check("In {f3} we stop. Alex is {f20} then.", ages))).toBe(
        "In 2033 (Alex 46, Sam 42) we stop. Alex is 46 then.",
      );
    });

    it("writes the year's ages when the stream ends with its sentence open", () => {
      const answer = createAnswerCheck(ages);
      const steps = ["In {f3}, Alex is ", "{f20}"].map((d) => answer.push(d));
      expect(emitted(steps)).toEqual(["In ", ""]);
      expect(answer.finish()).toEqual({
        ok: true,
        emit: "2033 (Sam 42), Alex is 46",
        text: "In 2033 (Sam 42), Alex is 46",
      });
    });

    it("holds a year's cite until its sentence ends, and never rewrites what it sent", () => {
      const answer = createAnswerCheck(ages);
      const steps = [
        "Then ",
        "in {f3}",
        ", Alex is {f20}",
        " today. Next.",
      ].map((d) => answer.push(d));
      expect(emitted(steps)).toEqual([
        "Then ",
        "in ",
        "",
        "2033 (Sam 42), Alex is 46 today. ",
      ]);
    });

    it("leaves off the ages a call's fallback figure writes once", () => {
      const calls: CiteContext = {
        ...ages,
        readings: [
          {
            reading: "coastFire",
            answers: [
              { basis: "general", leads: true, figures: ["f3", "f20"] },
            ],
            shownOn: { page: "Retirement", card: "Coast FIRE" },
          },
          {
            reading: "coastFire",
            answers: [
              { basis: "general", leads: true, figures: ["f3", "f21"] },
            ],
            shownOn: { page: "Retirement", card: "Coast FIRE" },
          },
        ],
      };
      const lines = fallbackAnswer(calls, ["f3", "f20", "f21"])
        .split("\n\n")
        .slice(1);
      const written = lines.join("\n");
      expect(written.match(/Alex 46/g) ?? []).toHaveLength(1);
      expect(written.match(/Sam 42/g) ?? []).toHaveLength(1);
    });

    it("leaves another year's ages alone", () => {
      expect(
        text(check("Alex is {f20} in {f3}; fixed returns say {f2}.", ages)),
      ).toBe(
        "Alex is 46 in 2033 (Sam 42); fixed returns say today, 2026 (Alex 39, Sam 35).",
      );
    });
  });

  it("strips bold, headings and tables, never the words", () => {
    expect(
      text(
        check(
          "## Short answer\n**Yes**, at {f4}.\n| Saved | Rate |\n|---|---|\n| yes | {f4} |",
        ),
      ),
    ).toBe("Short answer\nYes, at 18%.\nSaved, Rate\nyes, 18%");
  });
});

describe("what passes", () => {
  it("fails an id this question didn't send (rule 1)", () => {
    const step = check("You could stop in {f9}.");
    expect(step).toEqual({
      ok: false,
      failure: { rule: "unknownFigure", keys: [], said: "{f9}" },
    });
    expect(rule(check("{f1:long} saved."))).toBe("unknownFigure");
  });

  it("passes a page string copied whole, and nothing that merely contains it (rule 2)", () => {
    expect(text(check("You have $1,240,000, about $1.2 million."))).toBe(
      "You have $1,240,000, about $1.2 million.",
    );
    expect(rule(check("A rate of 165% would be odd."))).toBe("unsourcedNumber");
    expect(rule(check("You have $1,240,000,000."))).toBe("unsourcedNumber");
  });

  it("fails a copied plan year and says to cite it (rule 2)", () => {
    const step = check("Contributions could stop in 2033.");
    expect(step).toEqual({
      ok: false,
      failure: {
        rule: "citePlanYear",
        keys: ["coastFire.simulation.stopYear"],
        said: "2033",
      },
    });
    if (!step.ok)
      expect(regenerateNote(step.failure)).toContain("cite it by id");
  });

  it("fails a computed percent that equals another figure's number", () => {
    const step = check("You hold {f6} accounts, so each is about 12% of {f1}.");
    expect(step.ok ? null : step.failure).toEqual({
      rule: "unsourcedNumber",
      keys: [],
      said: "12%",
      number: "percent",
    });
  });

  it("passes a number the household wrote, and no other (rule 3)", () => {
    expect(rule(check("A $5,000 trip in 2030 is possible, at {f4}."))).toBe(
      "passed",
    );
    expect(rule(check("A $6,000 trip is possible."))).toBe("unsourcedNumber");
    expect(rule(check("Spending five thousand a month is fine."))).toBe(
      "passed",
    );
  });

  it("passes an explain number unless the sentence makes it the household's (rule 4)", () => {
    expect(rule(check("The general limit is $24,500 for each person."))).toBe(
      "passed",
    );
    expect(rule(check("Your limit is $24,500."))).toBe("unsourcedNumber");
    expect(rule(check("The limit is $24,500, which you can reach."))).toBe(
      "unsourcedNumber",
    );
  });

  it("passes one to three, list markers and account-type names; fails other numbers (rule 5)", () => {
    expect(
      rule(
        check(
          "One, two or three steps:\n1. Save {f4}.\n2) Check your 401(k).\n3. Done.",
        ),
      ),
    ).toBe("passed");
    expect(rule(check("You have four accounts."))).toBe("unsourcedNumber");
    expect(rule(check("About ten percent of pay."))).toBe("unsourcedNumber");
    expect(rule(check("Add a million."))).toBe("unsourcedNumber");
    expect(rule(check("Then 2 accounts remain."))).toBe("unsourcedNumber");
    expect(rule(check("Alex is 46 then."))).toBe("unsourcedNumber");
  });
});

describe("the lead check", () => {
  it("fails the weaker answer cited before the leading one", () => {
    const step = check("At fixed returns you could stop {f2}.");
    expect(step.ok ? null : step.failure).toEqual({
      rule: "leadFirst",
      keys: ["coastFire.fixedReturns.stopYear"],
      said: "{f2}",
      lead: ["f3"],
    });
    expect(
      rule(check("Stop in {f3} in the Simulation; {f2} at fixed returns.")),
    ).toBe("passed");
  });

  it("names the leading figure in the regenerate note, the page sentence's first", () => {
    const context: CiteContext = {
      ...CONTEXT,
      readings: [
        {
          ...CONTEXT.readings[0]!,
          answers: [
            { basis: "simulation", leads: true, figures: ["f3", "f4"] },
            { basis: "fixedReturns", leads: false, figures: ["f2"] },
          ],
          pageSays: { template: "Your savings rate is {f4}.", figures: ["f4"] },
        },
      ],
    };
    const step = check("At fixed returns you could stop {f2}.", context);
    if (step.ok) throw new Error("expected a failure");
    expect(step.failure.lead).toEqual(["f4", "f3"]);
    expect(regenerateNote(step.failure)).toBe(
      '"{f2}" is from an answer the page doesn\'t lead with; cite {f4} before it.',
    );
  });

  it("names the failing call's own lead when one reading is called twice", () => {
    const coastFire = CONTEXT.readings[0]!;
    const context: CiteContext = {
      ...CONTEXT,
      readings: [
        coastFire,
        {
          ...coastFire,
          answers: [
            { basis: "simulation", leads: true, figures: ["f5"] },
            { basis: "fixedReturns", leads: false, figures: ["f6"] },
          ],
          pageSays: { template: "It succeeds in {f5}.", figures: ["f5"] },
        },
      ],
    };
    const step = check("There are {f6} at fixed returns.", context);
    if (step.ok) throw new Error("expected a failure");
    expect(step.failure.lead).toEqual(["f5"]);
  });

  it("keeps the general note when no figure leads", () => {
    expect(regenerateNote({ rule: "leadFirst", keys: [], said: "{f2}" })).toBe(
      '"{f2}" is from an answer the page doesn\'t lead with; give the leading answer first.',
    );
  });

  it("keeps the leading figure out of the log", () => {
    const step = check("At fixed returns you could stop {f2}.");
    if (step.ok) throw new Error("expected a failure");
    expect(failureForLog(step.failure)).toEqual({
      rule: "leadFirst",
      keys: ["coastFire.fixedReturns.stopYear"],
    });
  });
});

describe("marked estimates", () => {
  it("passes an estimate's own numbers when it cites a figure that was sent", () => {
    expect(
      text(
        check("Saving more helps [estimate: about 20% of pay, up from {f4}]."),
      ),
    ).toBe("Saving more helps (estimate: about 20% of pay, up from 18%).");
  });

  it("fails an estimate with no figure, an unknown figure, or no end", () => {
    expect(rule(check("Try [estimate: about 20%]."))).toBe("estimateFigures");
    expect(rule(check("Try [estimate: about 20% from {f9}]."))).toBe(
      "unknownFigure",
    );
    expect(rule(check("Try [estimate: about 20% from {f4}"))).toBe(
      "estimateFigures",
    );
    expect(rule(check("About 20% [estimate: from {f4}]."))).toBe(
      "unsourcedNumber",
    );
  });
});

/** Streams `deltas`, returning each push's step and the final step. */
function stream(deltas: string[]) {
  const answer = createAnswerCheck(CONTEXT);
  const steps = deltas.map((d) => answer.push(d));
  return { steps, last: answer.finish() };
}
const emitted = (steps: { ok: boolean; emit?: string }[]) =>
  steps.map((s) => s.emit ?? "");

describe("streaming", () => {
  it("holds text back until a cite's braces close", () => {
    const { steps, last } = stream([
      "Contributions could stop in {f",
      "3}. Then",
      " nothing.",
    ]);
    expect(emitted(steps)).toEqual([
      "Contributions could stop in ",
      "",
      "2033 (Alex 46, Sam 42). Then ",
    ]);
    expect(last).toEqual({
      ok: true,
      emit: "nothing.",
      text: "Contributions could stop in 2033 (Alex 46, Sam 42). Then nothing.",
    });
  });

  it("judges a number only once it is whole", () => {
    const { steps, last } = stream(["You have $1,2", "40,000 now", "."]);
    expect(steps.every((s) => s.ok)).toBe(true);
    expect(last.ok && last.text).toBe("You have $1,240,000 now.");
    const split = stream(["About $1,2", "50,000 left", "."]);
    expect(split.steps.every((s) => s.ok)).toBe(true);
    expect(split.last.ok ? null : split.last.failure.said).toBe("$1,250,000");
  });

  it("waits for a scale word that may follow a number", () => {
    const { steps } = stream(["You have $1.2 mil", "lion saved"]);
    expect(steps.map((s) => s.ok)).toEqual([true, true]);
    expect(emitted(steps).join("")).toBe("You have ");
  });

  it("fails as soon as a number is whole, and keeps failing", () => {
    const answer = createAnswerCheck(CONTEXT);
    expect(answer.push("You have $9 left. More").ok).toBe(false);
    expect(answer.push(" text")).toEqual({
      ok: false,
      failure: {
        rule: "unsourcedNumber",
        keys: [],
        said: "$9",
        number: "dollar",
      },
    });
  });

  it("holds an explain number until its sentence shows whose it is", () => {
    const { steps, last } = stream([
      "The limit is $24,500 a",
      " person for each of you. Next",
    ]);
    expect(steps[0]).toEqual({ ok: true, emit: "The limit is " });
    expect(steps[1]?.ok).toBe(false);
    expect(last.ok).toBe(false);
  });

  it("holds a heading or table line until it ends, and a lone star", () => {
    const { steps, last } = stream(["# Ans", "wer\nYes *", "*now** {f4}"]);
    expect(emitted(steps)).toEqual(["", "Answer\nYes ", "now "]);
    expect(last.ok && last.text).toBe("Answer\nYes now 18%");
  });
});

describe("failure output", () => {
  it("logs the rule and figure keys, never the text", () => {
    const step = check("Contributions could stop in 2033.");
    if (step.ok) throw new Error("expected a failure");
    expect(failureForLog(step.failure)).toEqual({
      rule: "citePlanYear",
      keys: ["coastFire.simulation.stopYear"],
    });
  });

  it("logs an unsourced number's kind, never its value", () => {
    const kinds = [
      ["You'd have $2.1 million.", "dollar"],
      ["About 72% of trials pass.", "percent"],
      ["The plan starts in 2025.", "year"],
      ["Alex would be 40 then.", "age"],
      ["You would be age 40 then.", "age"],
      ["Year 1 of the withdrawal.", "count"],
      ["Ledgr has 98 calculations.", "count"],
      ["Inflation runs 2.50% a year.", "percent"],
      ["That is seventy pages.", "words"],
    ] as const;
    const context = { ...CONTEXT, explainText: [] };
    for (const [answer, number] of kinds) {
      const step = check(answer, context);
      if (step.ok) throw new Error(`expected a failure: ${answer}`);
      expect(failureForLog(step.failure), answer).toEqual({
        rule: "unsourcedNumber",
        keys: [],
        number,
      });
    }
  });

  it("names what failed in the regenerate note", () => {
    const step = check("You'd have $2.1 million.");
    if (step.ok) throw new Error("expected a failure");
    expect(regenerateNote(step.failure)).toBe(
      '"$2.1 million" isn\'t a figure Ledgr sent; cite figures by id.',
    );
  });

  it("falls back to each reading's own sentence and where it is shown", () => {
    expect(fallbackAnswer(CONTEXT)).toBe(
      "I couldn't check my answer against Ledgr's figures, so here is what Ledgr shows:\n\n" +
        "Contributions could stop in 2033 (Alex 46, Sam 42). (Retirement, Coast FIRE)",
    );
    expect(fallbackAnswer({ ...CONTEXT, readings: [] })).not.toMatch(/\d/);
  });

  it("lists a reading's leading figures, as their cites write them, when it has no page sentence", () => {
    const context: CiteContext = {
      ...CONTEXT,
      figures: [
        ...CONTEXT.figures,
        { id: "f8", key: "withdrawal.year1", label: "Withdrawal", ...MONEY },
        { id: "f9", key: "withdrawal.other", label: "Other", display: "7%" },
      ],
      readings: [
        {
          reading: "withdrawal",
          answers: [
            { basis: "simulation", leads: true, figures: ["f8"] },
            { basis: "fixedReturns", leads: false, figures: ["f9"] },
          ],
          shownOn: { page: "Dashboard", card: "Retirement" },
        },
      ],
    };
    const said = fallbackAnswer(context);
    expect(said).toBe(
      "I couldn't check my answer against Ledgr's figures, so here is what Ledgr shows:\n\n" +
        "Withdrawal (Simulation): $52,000 in today's dollars (Dashboard, Retirement)",
    );
    expect(said).not.toMatch(/no page sentence/);
  });

  it("names each line's answer and dollars where a label is shared across answers", () => {
    const end = (n: number, display: string, dollars: Dollars) => ({
      id: `f${n}`,
      key: "nestEgg.endBalance",
      label: "End Balance",
      display,
      dollars,
    });
    const context: CiteContext = {
      ...CONTEXT,
      figures: [
        end(50, "$820,809.44", { today: true }),
        end(51, "$796,603.54", { today: true }),
        end(52, "$3,022,254.01", { yearOf: 2079 }),
      ],
      readings: [
        {
          reading: "nestEgg",
          answers: [
            { basis: "simulation", leads: true, figures: ["f50"] },
            { basis: "fixedReturns", leads: false, figures: ["f51", "f52"] },
          ],
          shownOn: { page: "Retirement", card: "End Balance" },
        },
      ],
    };
    expect(
      fallbackAnswer(context, ["f50", "f51", "f52"]).split("\n\n").slice(1),
    ).toEqual([
      "End Balance (Simulation): $820,809.44 in today's dollars (Retirement, End Balance)",
      "End Balance (Fixed-return plan): $796,603.54 in today's dollars (Retirement, End Balance)",
      "End Balance (Fixed-return plan): $3,022,254.01 in 2079 dollars (Retirement, End Balance)",
    ]);
  });

  it("names which item each line is, writes a repeated page once, and counts what it leaves out", () => {
    const item = (n: number) => ({
      id: `f1${n}`,
      key: "budget.itemAmount",
      label: "Item amount",
      display: `$${n}00`,
      of: ["Household", `Item ${n}`],
    });
    const context: CiteContext = {
      ...CONTEXT,
      figures: Array.from({ length: 8 }, (_, i) => item(i + 1)),
      readings: [
        {
          reading: "budget",
          answers: [
            {
              basis: "budget",
              leads: true,
              figures: Array.from({ length: 8 }, (_, i) => `f1${i + 1}`),
            },
          ],
          shownOn: { page: "Budget", card: "Budget" },
        },
      ],
    };
    const lines = fallbackAnswer(context).split("\n\n").slice(1);
    expect(lines).toHaveLength(7);
    expect(lines[0]).toBe("Item amount (Household, Item 1): $100 (Budget)");
    expect(lines[5]).toBe("Item amount (Household, Item 6): $600 (Budget)");
    expect(lines[6]).toBe("and 2 more on Budget");
  });

  // Two identical nest egg calls, plus readings the failed answer never cites.
  const asked: CiteContext = {
    ...CONTEXT,
    figures: [
      ...CONTEXT.figures,
      { id: "f8", key: "taxes.year", label: "Tax year", display: "2026" },
      {
        id: "f9",
        key: "paycheck.netPay",
        label: "Take-home per check",
        ...MONEY,
        of: ["Alex"],
        shownOn: { page: "Paycheck", card: "Paycheck" },
      },
      { id: "f10", key: "egg.end", label: "End balance", ...MONEY },
      { id: "f11", key: "egg.end", label: "End balance", ...MONEY },
      { id: "f12", key: "egg.other", label: "Other", display: "7%" },
      { id: "f13", key: "egg.other", label: "Other", display: "7%" },
    ],
    readings: [
      {
        reading: "paycheck",
        answers: [{ basis: "general", leads: true, figures: ["f8", "f9"] }],
        shownOn: { page: "Taxes this year", card: "Projected tax" },
      },
      {
        reading: "nestEgg",
        answers: [{ basis: "general", leads: true, figures: ["f10", "f13"] }],
        shownOn: { page: "Retirement", card: "Nest Egg" },
      },
      ...CONTEXT.readings,
      {
        reading: "nestEgg",
        answers: [{ basis: "general", leads: true, figures: ["f11", "f12"] }],
        shownOn: { page: "Retirement", card: "Nest Egg" },
      },
    ],
  };

  it("lists only what the failed answer cited, each reading once, its sentence first", () => {
    const lines = fallbackAnswer(asked, ["f9", "f11", "f3", "f9"]).split(
      "\n\n",
    );
    expect(lines.slice(1)).toEqual([
      "Take-home per check (Alex): $52,000 in today's dollars (Paycheck)",
      "Contributions could stop in 2033 (Alex 46, Sam 42). (Retirement, Coast FIRE)",
      "End balance: $52,000 in today's dollars (Retirement, Nest Egg)",
    ]);
  });

  it("reads the ids a failed answer cites, estimates included, each once", () => {
    expect(citedIds("{f2}, [estimate: half of {f3}] and {f2}.")).toEqual([
      "f2",
      "f3",
    ]);
  });

  it("with nothing cited, lists every call, leaving out what one already said", () => {
    const lines = fallbackAnswer(asked).split("\n\n").slice(1);
    expect(lines).toEqual([
      "Tax year: 2026 (Taxes this year, Projected tax)",
      "Take-home per check (Alex): $52,000 in today's dollars (Paycheck)",
      "End balance: $52,000 in today's dollars (Retirement, Nest Egg)",
      "Other: 7% (Retirement, Nest Egg)",
      "Contributions could stop in 2033 (Alex 46, Sam 42). (Retirement, Coast FIRE)",
    ]);
  });

  it("keeps two calls of one reading for different years apart", () => {
    const year = (n: number, at: number): CiteContext["figures"] => [
      {
        id: `f${n}`,
        key: "year.year",
        label: "Year",
        display: String(at),
        planYear: planYear(at, PEOPLE),
      },
      { id: `f${n + 1}`, key: "year.end", label: "End balance", ...MONEY },
    ];
    const call = (n: number): CiteContext["readings"][number] => ({
      reading: "year",
      answers: [
        { basis: "setting", leads: true, figures: [`f${n}`, `f${n + 1}`] },
      ],
      shownOn: { page: "Retirement", card: "Year" },
    });
    // No page sentence, as the year reading sends once the Simulation has run.
    const twoYears: CiteContext = {
      ...CONTEXT,
      figures: [...year(1, 2035), ...year(3, 2045)],
      readings: [call(1), call(3)],
    };
    const expected = [
      "Year: 2035 (Alex 48, Sam 44) (Retirement, Year)",
      "End balance: $52,000 in today's dollars (Retirement, Year)",
      "Year: 2045 (Alex 58, Sam 54) (Retirement, Year)",
      "End balance: $52,000 in today's dollars (Retirement, Year)",
    ];
    expect(
      fallbackAnswer(twoYears, ["f2", "f4"]).split("\n\n").slice(1),
    ).toEqual(expected);
    expect(fallbackAnswer(twoYears).split("\n\n").slice(1)).toEqual(expected);
  });

  it("marks as written only the lines it sends, so a cut line hides no snapshot's day", () => {
    // Six bare counts lead; the seventh, cut by the cap, is the first amount of the snapshot.
    const count = (n: number) => ({
      id: `f2${n}`,
      key: "savings.goalCount",
      label: "Goals",
      display: `${n}`,
    });
    const recorded = (n: number) => ({
      id: `f2${n}`,
      key: "savings.goalBalance",
      label: "Goal balance",
      display: `$${n}00`,
      dollars: { recordedOn: "2025-01-15" },
    });
    const context: CiteContext = {
      ...CONTEXT,
      figures: [
        ...Array.from({ length: 6 }, (_, i) => count(i + 1)),
        recorded(7),
        recorded(8),
      ],
      readings: [
        {
          reading: "savings",
          answers: [
            {
              basis: "recorded",
              leads: true,
              figures: Array.from({ length: 7 }, (_, i) => `f2${i + 1}`),
            },
          ],
          shownOn: { page: "Savings", card: "Savings" },
        },
        {
          reading: "emergencyFund",
          answers: [{ basis: "general", leads: true, figures: ["f28"] }],
          shownOn: { page: "Savings", card: "Emergency fund" },
        },
      ],
    };
    const lines = fallbackAnswer(context).split("\n\n").slice(1);
    expect(lines[6]).toBe("and 1 more on Savings");
    expect(lines[7]).toBe(
      "Goal balance: $800 as recorded on Jan 15, 2025 (Savings, Emergency fund)",
    );
  });
});
