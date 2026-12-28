/** An amount's period in an answer (src/server/chat/cite-render.ts, cite-period.ts): each cite
 *  writes it, once. Amounts are made up. */
import { describe, it, expect } from "vitest";
import {
  checkAnswer,
  createAnswerCheck,
  type FinalStep,
} from "@/server/chat/cite";
import { fallbackAnswer } from "@/server/chat/cite-fallback";
import {
  citable,
  type CitableFigure,
  type CiteContext,
} from "@/server/chat/cite-render";
import { ledgr } from "@/server/readings/ledgr-text";

const amount = (
  id: string,
  key: string,
  display: string,
  period: string,
  every?: CitableFigure["every"],
): CitableFigure => ({
  id,
  key,
  label: key,
  display,
  period,
  every,
});

const BUDGET = amount("f1", "budget.categoryTotal", "$200", "a month", "month");
const SPENT = amount(
  "f2",
  "yearCompareSpending.spentLater",
  "$3,150",
  "in 2025",
);
const BALANCE: CitableFigure = {
  id: "f5",
  key: "portfolio.total",
  label: "Balances",
  display: "$9,000",
  dollars: { recordedOn: "2025-01-15" },
};

const contextOf = (figures: CitableFigure[]): CiteContext => ({
  figures,
  readings: [],
  householdText: ["Is our $500 limit enough?"],
  explainText: [],
});
const CONTEXT = contextOf([BUDGET, SPENT, BALANCE]);

const said = (step: FinalStep) =>
  step.ok ? step.text : `FAILED ${step.failure.rule}`;
const verdict = (answer: string) => {
  const step = checkAnswer(answer, CONTEXT);
  return step.ok ? "passed" : step.failure.rule;
};

describe("an amount states its period", () => {
  it("is written after each cite, a repeat too", () => {
    expect(
      said(checkAnswer("Dining: {f1}, and {f2}. Again {f1}.", CONTEXT)),
    ).toBe("Dining: $200 a month, and $3,150 in 2025. Again $200 a month.");
  });

  it("isn't written twice when the answer's words already say it", () => {
    for (const answer of ["{f1} a month", "{f1} per month", "{f1} each month."])
      expect(said(checkAnswer(answer, CONTEXT))).toBe(
        answer.replace("{f1}", "$200"),
      );
    expect(said(checkAnswer("{f1} amounts", CONTEXT))).toBe(
      "$200 a month amounts",
    );
  });

  it("is the recorded day for a balance, once for those that share it", () => {
    expect(said(checkAnswer("{f5} and {f5}", CONTEXT))).toBe(
      "$9,000 as recorded on Jan 15, 2025 and $9,000",
    );
  });

  it("streams without rewriting what it sent", () => {
    const check = createAnswerCheck(CONTEXT);
    const sent = ["It is {f1}", " a", " month, ", "{f1}", " now."].map(
      (delta) => {
        const step = check.push(delta);
        return step.ok ? step.emit : "FAILED";
      },
    );
    const last = check.finish();
    expect(last.ok && sent.join("") + last.emit).toBe(
      "It is $200 a month, $200 a month now.",
    );
  });

  it("isn't written twice after a short or joined wording", () => {
    for (const answer of ["{f1} monthly.", "{f1}/month."])
      expect(said(checkAnswer(answer, CONTEXT))).toBe(
        answer.replace("{f1}", "$200"),
      );
  });

  it("can't be given another period by the words after its cite", () => {
    expect(verdict("Dining is {f1} a year.")).toBe("otherPeriod");
    expect(verdict("Dining is {f1} annually.")).toBe("otherPeriod");
  });

  it("is said only by whole words", () => {
    const pay = contextOf([
      amount("f8", "paycheck.net", "$1,200", "a paycheck", "paycheck"),
    ]);
    for (const [answer, passes] of [
      ["$1,200 goes to a checking account.", false],
      ["$1,200 a check goes there.", true],
      ["It is $1,200/paycheck.", true],
    ] as const)
      expect(checkAnswer(answer, pay).ok, answer).toBe(passes);
  });

  it("names a recorded year once, where its period declares it", () => {
    const recorded = {
      id: "f9",
      key: "netWorth.total",
      label: ledgr("Net worth"),
      kind: "money",
      value: 1,
      display: ledgr("$9,000"),
      means: ledgr("Net worth"),
      basis: "recorded",
      dollars: { yearOf: 2025 },
      period: ledgr("in 2025"),
      shownOn: { page: ledgr("Net Worth"), card: ledgr("History") },
    } as const;
    const declared = citable({ ...recorded, namesDollarYear: true });
    expect(said(checkAnswer("{f9}", contextOf([declared])))).toBe(
      "$9,000 in 2025",
    );
    // The words alone don't say the dollars, and a later amount still says its own.
    const undeclared = citable({ ...recorded, id: "f10" });
    expect(
      said(checkAnswer("{f9}, {f10}", contextOf([declared, undeclared]))),
    ).toBe("$9,000 in 2025, $9,000 in 2025 in 2025 dollars");
  });

  it("is checked for a period worded at length", () => {
    const planned = contextOf([
      amount(
        "f6",
        "planSettings.spending",
        "$40,000",
        "a year at the start of retirement",
        "year",
      ),
    ]);
    for (const [answer, rule] of [
      ["Spending is {f6} a month.", "otherPeriod"],
      ["Spending is $40,000.", "amountPeriod"],
    ] as const) {
      const step = checkAnswer(answer, planned);
      expect(step.ok ? "passed" : step.failure.rule, answer).toBe(rule);
    }
  });

  it("isn't added inside a page sentence copied whole", () => {
    const template = "Add about {f7} to your fund.";
    const context: CiteContext = {
      ...contextOf([amount("f7", "fund.short", "$900", "still to save")]),
      readings: [
        {
          reading: "fund",
          answers: [],
          pageSays: { template, figures: ["f7"] },
          shownOn: { page: "Savings", card: "Savings" },
        },
      ],
    };
    const said = "Add about $900 to your fund.";
    expect(fallbackAnswer(context)).toContain(said);
    const check = createAnswerCheck(context);
    const emitted = ["Add about {f7}", " to your", " fund."].map((delta) => {
      const step = check.push(delta);
      return step.ok ? step.emit : "FAILED";
    });
    const last = check.finish();
    expect(last.ok && emitted.join("") + last.emit).toBe(said);
    // In the answer's own words it says its period.
    const own = checkAnswer("You have {f7}.", context);
    expect(own.ok && own.text).toBe("You have $900 still to save.");
  });

  it("takes only a bare year from a period as Ledgr's own number", () => {
    const dated = contextOf([{ ...SPENT, period: "in 12/2026 so far" }]);
    const ruled = (answer: string) => {
      const step = checkAnswer(answer, dated);
      return step.ok ? "passed" : step.failure.rule;
    };
    for (const answer of [
      "Keep $12 aside.",
      "That covers 12 months.",
      "$2,026 was spent.",
    ])
      expect(ruled(answer), answer).toBe("unsourcedNumber");
    expect(ruled("Your 2026 spending was {f2}.")).toBe("passed");
  });

  it("fails a copied amount whose sentence doesn't say it", () => {
    expect(verdict("Dining is $200.")).toBe("amountPeriod");
    for (const answer of [
      "Dining is $200 a month.",
      "The monthly Dining budget is $200.",
      "Your 2025 Dining spending was $3,150.",
      // A balance's day is written once for those that share it.
      "Balances were $9,000.",
      // The person's own number is theirs.
      "Your $500 limit.",
    ])
      expect(verdict(answer), answer).toBe("passed");
  });
});
