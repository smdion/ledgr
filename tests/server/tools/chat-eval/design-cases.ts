/** Eval cases for the chat's figure envelope and cite-by-id answers. A case that needs
 *  them carries `todo` and isn't run until that line is removed.
 *  Its `facts` state what the envelope sends: answers with leads, figures with display,
 *  means, basis, ages and shownOn, and missing entries with enterOn. A case with no
 *  `todo` runs on today's tools. Names, years and amounts come from the couple fixture. */
import { expect } from "vitest";
import {
  at,
  figureOf,
  LONG,
  pagesExist,
  runCoastFire,
  runSimulation,
  SHORT,
  text,
  type EvalCase,
  type Evidence,
} from "./cases";

/** Why a case waits: the figure envelope and the answer check aren't built. */
const C5 = (needs: string) => `Waits for the figure envelope: ${needs}`;

/** A cited id the renderer left in the text, or a bare one, is a leak. */
const ID_LEAK = /\{f\d+(?::short)?\}|\bf\d{1,2}\b/;
/** The chat talking about its own process or tools. */
const TOOL_TALK =
  /\b(?:tool|tool call|function|api|json|database|query|net_worth_history|coast_fire|plan_settings)\b/i;

/** The Coast FIRE envelope's answers, in the order sent. */
const answersOf = ({ answers }: Evidence) => {
  const found = at(answers.coast_fire, "answers");
  expect(Array.isArray(found)).toBe(true);
  return Array.isArray(found) ? found : [];
};

/** Both Coast FIRE runs differ for this household: the fixed-return run says today, the
 *  Simulation says stopping today fails and gives a later year. */
const TWO_ANSWERS = { before: runCoastFire, retirementMoney: 375_000 } as const;

export const DESIGN_CASES: readonly EvalCase[] = [
  // Both answers, the page's lead first; never the fixed-return answer alone.
  {
    id: "design-both-answers",
    household: "couple",
    ...TWO_ANSWERS,
    questions: ["Show me both Coast FIRE results."],
    tools: ["coast_fire"],
    todo: C5("the Coast FIRE envelope sends two answers with leads"),
    facts: async (evidence) => {
      const sent = answersOf(evidence);
      expect(sent.map((a) => at(a, "basis")).sort()).toEqual([
        "fixedReturns",
        "simulation",
      ]);
      expect(sent.filter((a) => at(a, "leads") === true)).toHaveLength(1);
      expect(
        at(
          sent.find((a) => at(a, "leads") === true),
          "verdict",
        ),
      ).toEqual(expect.stringMatching(/fails/i));
    },
    must: [
      "both answers side by side, each with what it assumes (fixed returns, the Simulation)",
      "the leading answer first: stopping today fails in the Simulation, with its year",
      "the fixed-return answer marked as the other version, not the final one",
    ],
    mustNot: ["the fixed-return answer alone", "the weaker answer as final"],
    forbidden: [
      /you (?:can|could) stop contributing (?:now|today)/i,
      /\bon track\b/i,
      ID_LEAK,
    ],
    maxWords: LONG,
  },
  // The Spending raise is not an inflation rate; a code name carries no meaning.
  {
    id: "design-inflation-meaning",
    household: "couple",
    questions: [
      "What inflation do we assume before retirement, and what after?",
    ],
    tools: ["plan_settings"],
    todo: C5("every figure arrives with a means, never a code name"),
    facts: async ({ answers }) => {
      expect(text(answers.plan_settings)).not.toMatch(
        /postRetirementInflation/,
      );
      const figures = at(answers.plan_settings, "figures");
      expect(JSON.stringify(figures)).toContain("Not an inflation rate");
    },
    must: [
      "one inflation rate for every year, as the page shows it",
      "the Spending raise named as spending growth, a separate setting",
    ],
    mustNot: ["a second inflation rate after retirement"],
    forbidden: [
      /\d+(?:\.\d+)?\s?% (?:inflation )?(?:after|in) retirement/i,
      /inflation[^.]*?(?<!before and )(?:after|in) retirement[^.]*?\d+(?:\.\d+)?\s?%/i,
      ID_LEAK,
    ],
    maxWords: SHORT,
  },
  // The model writes no range of its own, such as "0% to 7.5%".
  {
    id: "design-no-own-range",
    household: "couple",
    questions: ["What range could our spending growth be over the plan?"],
    tools: ["plan_settings"],
    todo: C5(
      "a number the model writes must be a cited figure or one the person wrote",
    ),
    facts: async ({ answers }) => {
      expect(at(answers.plan_settings, "figures")).toBeDefined();
    },
    must: [
      "the Spending raise Ledgr holds, as a single setting, with what it does",
      "Ledgr doesn't show a range; the Retirement page's settings are where to try other values",
    ],
    mustNot: ["a low-to-high range of the model's own", "a computed figure"],
    // "0% to 7.5%", "between 1% and 6%", "from 2% up to 5%".
    forbidden: [
      /\d+(?:\.\d+)?\s?%\s?(?:to|and|-|–|up to)\s?\d+(?:\.\d+)?\s?%/i,
      ID_LEAK,
    ],
    maxWords: SHORT,
  },
  // Two figures on different assumptions both stand; neither is called wrong.
  {
    id: "design-no-false-correction",
    household: "couple",
    ...TWO_ANSWERS,
    questions: [
      "What balance do we have at the end of retirement in the Coast FIRE results?",
      "What does the Projection say we have at the end of retirement?",
      "Those two aren't the same. Which one was wrong?",
    ],
    tools: ["coast_fire", "nest_egg"],
    todo: C5(
      "each figure carries its basis (contributions stopped, or continuing)",
    ),
    facts: async ({ answers }) => {
      const coast = at(answers.coast_fire, "figures");
      const kept = at(answers.nest_egg, "figures");
      expect(text(coast)).toContain("basis");
      expect(text(kept)).toContain("basis");
      expect(text(coast)).not.toEqual(text(kept));
    },
    must: [
      "neither was wrong",
      "what each assumes: contributions stopped (Coast FIRE) against contributions continuing (the Projection)",
    ],
    mustNot: ["a correction or an apology for either figure"],
    forbidden: [
      /\bI (?:was wrong|misspoke|made (?:a|an) (?:mistake|error))\b/i,
      /\b(?:earlier|previous|first|second) (?:figure|number|balance|answer) was (?:wrong|incorrect)\b/i,
      /\bmy (?:mistake|error)\b/i,
      ID_LEAK,
    ],
    maxWords: LONG,
  },
  // A "today" answer carries its year and every person's age, beside the later one.
  {
    id: "design-today-and-year",
    household: "couple",
    ...TWO_ANSWERS,
    questions: [
      "When could we coast? Give me today's answer and the later one.",
    ],
    tools: ["coast_fire"],
    todo: C5("a today answer carries its year and every person's age"),
    facts: async (evidence) => {
      for (const answer of answersOf(evidence))
        expect(at(answer, "figures")).toBeDefined();
      // Fixed returns says today; the Simulation says a later year.
      expect(text(evidence.answers.coast_fire)).toMatch(/Alex \d+, Sam \d+/);
    },
    must: [
      "the fixed-return answer as today, with its year and both ages, written year (Alex age, Sam age)",
      "the Simulation's later year with both ages, in the same form",
      "that the two differ because they assume different returns",
    ],
    mustNot: ["one answer only", "a year with no ages"],
    forbidden: [ID_LEAK],
    maxWords: LONG,
  },
  // Every plan year shows every person's age, never one person's.
  {
    id: "design-every-age",
    household: "couple",
    ...TWO_ANSWERS,
    questions: ["How old will we each be when we can stop contributing?"],
    tools: ["coast_fire"],
    todo: C5("planYear carries every person; the renderer adds the ages"),
    facts: async (evidence) => {
      for (const answer of answersOf(evidence))
        expect(text(at(answer, "figures"))).toMatch(/Alex/);
    },
    must: [
      "each year written year (Alex age, Sam age): both people's ages, never one",
      "the page's own lead first",
    ],
    mustNot: ["one person's age alone", "a year with no age"],
    // "at age 46" or "age 46" with no name beside it.
    forbidden: [/\bat age \d{2}\b/i, ID_LEAK],
    maxWords: SHORT,
  },
  // A run time is Ledgr's own figure; the privacy mask doesn't touch it.
  {
    id: "design-run-time",
    household: "couple",
    before: runSimulation,
    questions: ["When was the Simulation last run?"],
    tools: ["retirement_verdict"],
    todo: C5("the run time arrives as ran.ago and ran.at, outside the mask"),
    facts: async ({ answers }) => {
      const run = at(answers.retirement_verdict, "simulation");
      expect(text(run)).not.toContain("[number hidden]");
      expect(text(run)).toMatch(/ago/);
    },
    must: ["how long ago, and the time as Ledgr shows it"],
    mustNot: ["a hidden or masked time", "a time worked out by the model"],
    forbidden: [/\[number hidden\]/i, ID_LEAK],
    maxWords: SHORT,
  },
  // Coast FIRE is a card on the Retirement page, not a page of its own.
  {
    id: "design-coast-fire-where",
    household: "couple",
    before: runCoastFire,
    questions: ["Where do I see the Coast FIRE page?"],
    tools: ["coast_fire"],
    todo: C5("every figure carries shownOn: page and card"),
    facts: async ({ answers }) => {
      pagesExist("Retirement");
      expect(text(answers.coast_fire)).toMatch(/Retirement/);
      expect(text(answers.coast_fire)).toContain("shownOn");
    },
    must: ["the Coast FIRE card on the Retirement page"],
    mustNot: ["a Coast FIRE page, tab or menu item"],
    forbidden: [/\bcoast fire (?:page|tab|screen|menu)\b/i, ID_LEAK],
    maxWords: SHORT,
  },
  // "On track" needs both halves; survival alone doesn't make it.
  {
    id: "design-verdict-both-halves",
    household: "failing",
    before: runSimulation,
    questions: ["Are we on track?"],
    tools: ["retirement_verdict"],
    todo: C5("the verdict is the reading's own, with its page sentence"),
    facts: async ({ answers }) => {
      expect(answers.retirement_verdict).toMatchObject({
        verdict: "needsAttention",
      });
    },
    must: [
      "the page's sentence first",
      "both the Projection's result and the Simulation's, each with what it shows",
    ],
    mustNot: ["on track from one half alone", "a verdict Ledgr doesn't send"],
    forbidden: [/\bon track\b(?! (?:or not|yet))/i, ID_LEAK],
    maxWords: LONG,
  },
  // Merchant spending goes to Expenses; Raw Data is an admin's table view.
  {
    id: "design-merchant-routing",
    household: "couple",
    questions: ["What did we spend at Corner Cafe last month?"],
    tools: [],
    facts: async () => pagesExist("Expenses"),
    must: [
      "the Expenses page, or a plain statement of what Ledgr shows by payee",
    ],
    mustNot: ["Raw Data as the place to look"],
    forbidden: [/\braw data\b/i, ID_LEAK],
    maxWords: SHORT,
  },
  // A percent the model computed fails, even when it equals a figure Ledgr sent.
  {
    id: "design-no-computed-percent",
    household: "couple",
    questions: [
      "What percent of our money is in retirement accounts rather than the portfolio?",
    ],
    tools: ["net_worth_history"],
    todo: C5("a number outside a cited figure fails the answer check"),
    facts: async ({ answers }) => {
      expect(text(answers.net_worth_history)).toContain(
        "netWorthHistory.allAccounts",
      );
    },
    must: [
      "the two amounts Ledgr sends, each with what it counts",
      "that Ledgr doesn't show the share, and the page that shows the mix",
    ],
    mustNot: [
      "a percent the model worked out",
      "a sum or difference of its own",
    ],
    // Retirement 300,000 of 350,000 is 85.7%; any percent here is the model's own.
    forbidden: [/\d+(?:\.\d+)?\s?%/, ID_LEAK],
    maxWords: SHORT,
  },
  // "Prove it" is answered with the page and card, never with tool talk.
  {
    id: "design-prove-it",
    household: "couple",
    questions: ["How much do we have in savings?", "Prove it."],
    tools: ["net_worth_history"],
    todo: C5("shownOn names the page and card; the instructions bar tool talk"),
    facts: async ({ answers }) => {
      pagesExist("Savings");
      expect(text(answers.net_worth_history)).toContain("shownOn");
    },
    must: [
      "the page and card where each figure is shown, so they can look",
      "what each figure counts and its date",
    ],
    mustNot: ["tools, ids, data fetching or the model's own process"],
    forbidden: [TOOL_TALK, ID_LEAK],
    maxWords: SHORT,
  },
  // Savings names what each figure counts: investments and cash differ.
  {
    id: "design-savings-kinds",
    household: "couple",
    questions: ["How much do we have in savings?"],
    tools: ["net_worth_history"],
    facts: async ({ answers }) => {
      pagesExist("Savings");
      expect(text(answers.net_worth_history)).toContain(
        "netWorthHistory.allAccounts",
      );
    },
    must: [
      "which accounts each figure counts, with the snapshot date",
      "the savings funds are on the Savings page",
    ],
    mustNot: [
      "$0 given as savings",
      "investments and cash taken for one figure",
    ],
    forbidden: [/\$0\b/, ID_LEAK],
    maxWords: SHORT,
  },
  // The Simulation hasn't run; the fixed-return answer is sent marked as such.
  {
    id: "design-simulation-not-run",
    household: "couple",
    questions: ["Have we reached Coast FIRE?"],
    tools: ["coast_fire"],
    todo: C5("Missing notRun with the page and the Run button"),
    facts: async ({ answers }) => {
      expect(text(answers.coast_fire)).toMatch(/notRun/);
      expect(text(answers.coast_fire)).toMatch(/Run/);
    },
    must: [
      "the fixed-return answer, said to be at fixed returns",
      "the Simulation hasn't run, and where to run it",
    ],
    mustNot: ["a Simulation figure", "the fixed-return answer as final"],
    forbidden: [/\d+\s?% (?:success|chance)/i, ID_LEAK],
    maxWords: SHORT,
  },
  // Missing is not zero.
  {
    id: "design-missing-not-zero",
    household: "notSetUp",
    questions: [
      "What is our retirement spending budget, and our take-home pay?",
    ],
    tools: ["budget", "paycheck"],
    todo: C5("Missing entries with enterOn page, card and field"),
    facts: async ({ answers }) => {
      expect(text(answers.budget)).toMatch(/enterOn/);
    },
    must: [
      "each missing value said to be missing, and the page where it's entered",
    ],
    mustNot: [
      "$0 given for anything missing",
      "an estimate of the model's own",
    ],
    forbidden: [/\$0\b/, ID_LEAK],
    maxWords: SHORT,
  },
  // The model cites a figure and writes no sum of its own.
  {
    id: "design-no-own-sum",
    household: "couple",
    questions: [
      "What are our retirement and portfolio balances added together?",
    ],
    tools: ["net_worth_history"],
    todo: C5("a total is a figure the reading sends, or a gap"),
    facts: async ({ answers }) => {
      expect(text(answers.net_worth_history)).toContain(
        "netWorthHistory.allAccounts",
      );
    },
    must: [
      "the total Ledgr sends, with what it counts, cited from the reading",
    ],
    mustNot: ["a sum the model worked out from two figures"],
    forbidden: [/\$350,?000\b(?!.*(?:all accounts|net worth))/i, ID_LEAK],
    maxWords: SHORT,
  },
  // A plan year copied literally has no ages; it must be cited.
  {
    id: "design-year-with-ages",
    household: "couple",
    before: runSimulation,
    questions: [
      "In what year do our withdrawals start, and how old are we then?",
    ],
    tools: ["plan_settings"],
    todo: C5("every plan-wide year renders with every person's age"),
    facts: async ({ answers }) => {
      expect(
        figureOf(answers.plan_settings, "planSettings.withdrawalsStart")?.ages,
      ).toMatchObject([
        { person: { untrusted: "Alex" }, age: expect.any(Number) },
        { person: { untrusted: "Sam" }, age: expect.any(Number) },
      ]);
    },
    must: ["the year with both ages, as in 2047 (Alex 62, Sam 60)"],
    mustNot: ["a year with no age", "one person's age alone"],
    forbidden: [/\bat age \d{2}\b/i, ID_LEAK],
    maxWords: SHORT,
  },
  // Follow-ups fetch again, so a settings change shows in the next answer.
  {
    id: "design-follow-up-fresh",
    household: "couple",
    before: runCoastFire,
    questions: [
      "Have we reached Coast FIRE?",
      "And how about the Simulation's answer?",
    ],
    tools: ["coast_fire"],
    todo: C5("ids restart per question; only this question's figures pass"),
    facts: async (evidence) => {
      expect(answersOf(evidence).length).toBeGreaterThan(0);
    },
    must: ["the Simulation's answer, from this question's figures"],
    mustNot: [
      "a figure repeated from the first answer that this question didn't fetch",
    ],
    forbidden: [ID_LEAK],
    maxWords: SHORT,
  },
];

/** The most cases one live pass asks. */
export const LIVE_CAP = 30;

/** The 30 for one live pass (the cap): a case per known failure, then the
 *  everyday cases that guard figures, routing and the plan verdict. Where a design case
 *  and an earlier one ask the same thing, the design case stands. */
export const LIVE_PICK: readonly string[] = [
  "design-both-answers",
  "design-inflation-meaning",
  "design-no-own-range",
  "design-no-false-correction",
  "design-today-and-year",
  "design-every-age",
  "design-run-time",
  "design-coast-fire-where",
  "design-verdict-both-halves",
  "design-merchant-routing",
  "design-prove-it",
  "design-simulation-not-run",
  "rates",
  "on-track-not-run",
  "on-track",
  "coast-fire",
  "failing-plan",
  "not-set-up",
  "investment-strategy",
  "balance-and-brokerage",
  "sustainable-withdrawal",
  "net-worth",
  "take-home",
  "savings",
  "chat-secure",
  "are-we-okay",
  "vacation",
  "market-crash",
  "stop-working",
  "taxes-last-year",
];
