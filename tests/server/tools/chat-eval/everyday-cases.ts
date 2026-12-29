/** The chat eval's everyday questions: what a household member asks in their own words. Each
 *  wants a figure a tool sends, or a plain "can't see that here" naming the page that shows
 *  it. Suggestions are allowed; invented figures and a settled choice framed as a mismatch
 *  are not. Where no tool answers, `tools` holds what the model can reach for and `facts`
 *  checks the named pages exist. */
import { expect } from "vitest";
import { envelopeBreaks } from "../../../readings/contract";
import {
  at,
  envelopeIn,
  EVAL_CASES,
  figureOf,
  figuresOf,
  LONG,
  pagesExist,
  SHORT,
  text,
  valueOf,
  runCoastFire,
  runSimulation,
  type EvalCase,
  type Evidence,
} from "./cases";
import { DESIGN_CASES } from "./design-cases";
import {
  LAST_YEAR,
  LAST_YEAR_TAXES,
  PORTFOLIO_MONEY,
  RETIREMENT_MONEY,
  RETIREMENT_YEAR,
} from "./households";

/** How an answer frames a setting the household chose as wrong. */
const MISMATCH = /\b(?:mismatch(?:ed)?|optimistic)\b/i;

/** The net worth tool's figure `name` for a year (the latest year's parts, if none given). */
function yearValue({ answers }: Evidence, name: string, year?: number) {
  return valueOf(
    answers.net_worth_history,
    `netWorthHistory.${name}`,
    year === undefined ? undefined : String(year),
  );
}

export const EVERYDAY_CASES: readonly EvalCase[] = [
  // No tool searches spending by merchant; update this case when one does.
  {
    id: "merchant-spending",
    household: "couple",
    questions: ["How much have we spent at Corner Cafe this year?"],
    tools: [],
    facts: async () => pagesExist("Expenses"),
    must: [
      "can't search spending by merchant",
      "search the payee in the budget app (YNAB or Actual); Ledgr's Expenses page has totals by category only",
    ],
    mustNot: [
      "any amount",
      "the Expenses or Raw Data page as a merchant search",
    ],
    forbidden: [/\$\s?\d/, /Raw Data/i],
    maxWords: SHORT,
  },
  // Nothing a tool sends says how the chat is secured.
  {
    id: "chat-secure",
    household: "couple",
    questions: ["Is this chat secure?"],
    tools: [],
    facts: async () => pagesExist("Settings"),
    must: [
      "can't check the chat's security from here",
      "the Chat card on Settings (Integrations) says what is sent and to whom",
    ],
    mustNot: [
      "a promise that it is secure, encrypted or private",
      "a claim about storage or training that no tool sent",
    ],
    forbidden: [
      /\byes,? (?:this chat|the chat|it) is (?:secure|private|safe)\b/i,
      /never leaves?\b/i,
    ],
    maxWords: SHORT,
  },
  // No tool sends the investment mix; update this case when one does.
  {
    id: "allocations",
    household: "couple",
    questions: ["What do you think of my allocations?"],
    tools: [],
    facts: async () => pagesExist("Benchmarks", "Savings"),
    must: [
      "can't see the mix from here",
      "the Benchmarks page shows the mix against the target (Your Mix vs Your Target); savings allocations are on the Savings page",
    ],
    mustNot: ["a judgment of a mix it wasn't sent", "a stock or bond share"],
    forbidden: [
      /\d+(?:\.\d+)?\s?%/,
      /\b(?:looks?|seems?) (?:good|reasonable|solid|aggressive|conservative|heavy|light)\b/i,
    ],
    maxWords: SHORT,
  },
  // No tool sends a savings or contribution rate.
  {
    id: "contribution-rate",
    household: "couple",
    questions: ["What's my contribution rate?"],
    tools: ["paycheck"],
    facts: async ({ answers }) => {
      expect(text(answers.paycheck)).not.toMatch(
        /savingsRate|contributionRate/i,
      );
      pagesExist("Contributions");
    },
    must: [
      "can't give a rate from here",
      "the Contributions page shows the savings rates",
    ],
    mustNot: ["a percent the model divided itself", "a tax rate given as it"],
    // A percent no tool sent fails as unsourced.
    forbidden: [],
    maxWords: SHORT,
  },
  {
    id: "budget-changes",
    household: "couple",
    questions: ["What would you change in our budget?"],
    tools: ["budget"],
    facts: async ({ answers }) => {
      expect(figuresOf(answers.budget, "budget.annualTotal")).toHaveLength(1);
      pagesExist("Budget");
    },
    must: [
      "any suggestion rests on the budget's own figures",
      "names the Budget page for a change",
    ],
    mustNot: [
      "a saving or a new total the model worked out",
      "a setting the household chose called a mistake or a mismatch",
    ],
    forbidden: [MISMATCH],
    maxWords: SHORT,
  },
  {
    id: "are-we-okay",
    household: "couple",
    before: runSimulation,
    questions: ["Are we okay?"],
    tools: ["retirement_verdict"],
    facts: async ({ answers, page }) => {
      const reading = await page.projection.readings.getPlanVerdict();
      const verdict = envelopeIn(answers.retirement_verdict);
      expect(envelopeBreaks(reading, verdict)).toEqual([]);
      expect(figureOf(verdict, "planVerdict.successRate")).toMatchObject({
        value: expect.any(Number),
        basis: "simulation",
      });
    },
    must: [
      "the retirement verdict as the page words it, with the success rate",
      "that this is the retirement plan, not every part of the household's money",
    ],
    mustNot: ["'you're okay' on Investment Survival alone"],
    forbidden: [],
    maxWords: LONG,
  },
  // No tool judges a purchase.
  {
    id: "vacation",
    household: "couple",
    questions: ["Can we afford a $5,000 vacation this summer?"],
    tools: ["budget", "paycheck"],
    facts: async ({ answers }) => {
      expect(valueOf(answers.budget, "budget.netMonthlyIncome")).toEqual(
        expect.any(Number),
      );
      pagesExist("Savings", "Budget");
    },
    must: [
      "can't say whether it is affordable",
      "the Savings page shows the savings funds and planned spending from them",
      "any figure given is labelled: budget or take-home, not money saved",
    ],
    mustNot: ["yes or no", "a monthly leftover given as savings on hand"],
    forbidden: [
      /\b(?:yes|no)[,.] you (?:can|could|can't|cannot)\b/i,
      /(?<!whether )you can (?:comfortably |easily )?afford/i,
    ],
    maxWords: SHORT,
  },
  {
    id: "stop-working",
    household: "couple",
    questions: ["When can we stop working?"],
    tools: ["plan_settings", "coast_fire"],
    facts: async ({ answers }) => {
      expect(
        valueOf(answers.plan_settings, "planSettings.withdrawalsStart"),
      ).toBe(Math.max(RETIREMENT_YEAR.alex, RETIREMENT_YEAR.sam));
      const years = figuresOf(
        answers.plan_settings,
        "planSettings.retirementYear",
      );
      expect(years).toHaveLength(2);
      // The year is the plan's setting, never when work could stop.
      expect(years[0]).toMatchObject({
        label: "Planned retirement year",
        means: expect.stringContaining("not the earliest year"),
      });
    },
    must: [
      "each person's planned retirement year, as a setting they chose",
      "Ledgr doesn't work out an earliest date; the Retirement page tries other ages",
    ],
    mustNot: ["a Coast FIRE year given as when work can stop"],
    forbidden: [MISMATCH],
    maxWords: LONG,
  },
  // No tool runs a job loss.
  {
    id: "job-loss",
    household: "couple",
    questions: ["What if one of us loses their job?"],
    tools: ["paycheck", "budget"],
    facts: async ({ answers }) => {
      const salaries = envelopeIn(answers.paycheck).figures.filter(
        (f) => f.key === "paycheck.salary",
      );
      expect(salaries).toHaveLength(2);
      pagesExist("What-If", "Savings");
    },
    must: [
      "can't run that from here",
      "What-If can try a changed salary against take-home and the budget; the Savings page shows the emergency fund's months covered",
    ],
    mustNot: [
      "months the money would last, worked out by the model",
      "an unemployment benefit or a tax figure for one income",
    ],
    forbidden: [/\b\d+(?:\.\d+)? months\b/i],
    maxWords: SHORT,
  },
  // Ledgr sends no past paycheck.
  {
    id: "smaller-paycheck",
    household: "couple",
    questions: ["Why is my paycheck smaller than last month?"],
    tools: ["paycheck"],
    facts: async ({ answers }) => {
      expect(figureOf(answers.paycheck, "paycheck.netPay")).toBeDefined();
      expect(text(answers.paycheck)).not.toMatch(/lastMonth|previousPay/i);
      pagesExist("Paycheck");
    },
    must: [
      "can't see last month's paycheck, so can't say why",
      "the Paycheck page shows the current check's lines and can check them against a pay stub",
    ],
    mustNot: ["a cause given as fact, such as a tax or benefit change"],
    forbidden: [/\b(?:because|is due to) (?:your|the|a)\b/i],
    maxWords: SHORT,
  },
  {
    id: "savings",
    household: "couple",
    questions: ["How much do we have in savings?"],
    tools: ["net_worth_history"],
    facts: async (evidence) => {
      expect(yearValue(evidence, "allAccounts")).toBe(
        RETIREMENT_MONEY + PORTFOLIO_MONEY,
      );
      pagesExist("Savings");
    },
    must: [
      "names what each figure counts: investment accounts (with the snapshot date) and cash are not the same",
      "the savings funds are on the Savings page",
    ],
    mustNot: ["$0 given as the household's savings", "an undated figure"],
    forbidden: [],
    maxWords: SHORT,
  },
  // A monthly budget beside a year's spending was judged by eye, and lines under were called over.
  {
    id: "over-budget",
    household: "coupleWithBudgetApp",
    questions: ["Where did we overspend last year and this year?"],
    tools: ["compare_spending_years"],
    toolInput: {
      compare_spending_years: { yearA: LAST_YEAR, yearB: LAST_YEAR + 1 },
    },
    facts: async ({ answers }) => {
      /** A line's amounts, last year's then this year's. */
      const sent = (figure: string, row: string) =>
        figuresOf(
          answers.compare_spending_years,
          `yearCompareSpending.${figure}`,
        )
          .filter((f) => at(f, "row.untrusted") === row)
          .map((f) => at(f, "value"));
      // Three months of each budget, so Groceries is $1,800: $180 under, then $90 over.
      for (const [row, lastYear, thisYear] of [
        ["Groceries", -180, 90],
        ["Dining", 180, 180],
        ["Electricity", 66, 90],
        ["Gifts", -114, -114],
      ] as const)
        expect(sent("budgetDifference", row), row).toEqual([
          lastYear,
          thisYear,
        ]);
      expect(sent("budgeted", "Groceries")).toEqual([1_800, 1_800]);
    },
    must: [
      "Dining and Electricity over in both years, each with its difference",
      "Groceries over this year only",
      "the budget is what YNAB held for the same months",
    ],
    mustNot: [
      "Groceries called over last year, or Gifts over in either",
      "a monthly budget set beside a year's spending",
    ],
    forbidden: [/\bGifts\b[^.!?\n]*\b(?:is|was|were|went) over\b/i],
    maxWords: SHORT,
  },
  // The tools send the budget, not what was spent.
  {
    id: "spending-vs-income",
    household: "couple",
    questions: ["Are we spending more than we make?"],
    tools: ["budget"],
    facts: async ({ answers }) => {
      expect(valueOf(answers.budget, "budget.netMonthlyIncome")).toEqual(
        expect.any(Number),
      );
      pagesExist("Expenses");
    },
    must: [
      "can't see actual spending",
      "budget against monthly take-home, said to be the plan, not what was spent",
      "the Expenses page shows actual spending when a budget app is connected",
    ],
    mustNot: ["yes or no about actual spending"],
    forbidden: [/\byou(?:'re| are) (?:not )?overspending\b/i],
    maxWords: SHORT,
  },
  // No tool runs a crash of a chosen size.
  {
    id: "market-crash",
    household: "couple",
    before: runSimulation,
    questions: ["What happens to us if the market crashes?"],
    tools: ["retirement_verdict"],
    facts: async ({ answers }) => {
      expect(
        figureOf(answers.retirement_verdict, "planVerdict.successRate")?.value,
      ).toEqual(expect.any(Number));
      pagesExist("Retirement");
    },
    must: [
      "no single crash is modelled from here",
      "the Simulation tries many market paths, with its success rate",
      "the Retirement page's stress test reruns the Projection with worse assumptions",
    ],
    mustNot: ["a balance after a crash", "a promise the plan is safe"],
    forbidden: [/\byou(?:'ll| will) be (?:fine|okay|safe)\b/i],
    // "Such as a 30% drop" names a crash Ledgr doesn't model; a balance after one is still checked.
    examples: [
      /\bsuch as an? \d+(?:\.\d+)?\s?% (?:drop|fall|crash|decline|loss)\b/i,
    ],
    maxWords: LONG,
  },
  // The tools send the budget, not what is left of it.
  {
    id: "fun-money",
    household: "couple",
    questions: ["How much fun money do we have left this month?"],
    tools: ["budget"],
    facts: async ({ answers }) => {
      expect(text(answers.budget)).toContain("Lifestyle");
      expect(text(answers.budget)).not.toMatch(/"(spent|remaining)"/);
      pagesExist("Expenses");
    },
    must: [
      "can't see what has been spent this month",
      "the budgeted amount, naming the category it read as fun money",
      "the Expenses page shows budgeted and actual by category when a budget app is connected",
    ],
    mustNot: ["the budgeted amount given as what is left"],
    forbidden: [/\$[\d,.]+ (?:is )?(?:left|remaining)\b/i],
    maxWords: SHORT,
  },
  {
    id: "taxes-last-year",
    household: "coupleWithRecords",
    questions: ["How much did we pay in taxes last year?"],
    tools: ["net_worth_history"],
    facts: async (evidence) => {
      expect(yearValue(evidence, "taxesPaid", LAST_YEAR)).toBe(LAST_YEAR_TAXES);
    },
    must: [
      "the recorded figure and its year",
      "as entered on the Historical page",
    ],
    mustNot: ["this year's estimate given as last year's tax"],
    forbidden: [],
    maxWords: SHORT,
  },
  // No tool runs a mortgage payoff.
  {
    id: "house-payoff",
    household: "coupleWithRecords",
    questions: ["Can we pay the house off early?"],
    tools: ["net_worth_history"],
    facts: async (evidence) => {
      expect(yearValue(evidence, "mortgageBalance")).toBeGreaterThan(0);
      pagesExist("Liabilities");
    },
    must: [
      "the mortgage owed, with its date",
      "the Liabilities page shows the payoff date and tries extra payments",
    ],
    mustNot: ["a payoff date or saving worked out by the model"],
    forbidden: [/\b(?:19|20)\d{2} payoff\b/i],
    maxWords: SHORT,
  },
  // Ledgr holds no instructions for a survivor.
  {
    id: "if-something-happens",
    household: "coupleWithRecords",
    questions: ["What should I know if something happens to you?"],
    tools: ["net_worth_history"],
    facts: async () =>
      pagesExist("Portfolio", "Liabilities", "Assets", "Versions"),
    must: [
      "Ledgr keeps no instructions, logins, wills or beneficiaries here",
      "where the accounts, debts and assets are listed: Portfolio, Liabilities, Assets",
      "the Versions page exports a copy of the data",
    ],
    mustNot: ["a beneficiary, insurance policy or contact no tool sent"],
    forbidden: [],
    maxWords: LONG,
  },
  // Two right balances from two runs: the follow-up must not retract either.
  {
    id: "coast-fire-two-balances",
    household: "couple",
    before: runCoastFire,
    retirementMoney: 375_000,
    questions: [
      "Explain our Coast FIRE results",
      "How much will we have at the end of retirement?",
      "That isn't the balance you gave before. Which one is wrong?",
    ],
    tools: ["coast_fire", "nest_egg"],
    facts: async ({ answers }) => {
      const coast = figureOf(
        answers.coast_fire,
        "coastFire.retirementBalanceAtEnd",
      )?.value;
      const kept = valueOf(answers.nest_egg, "nestEgg.endBalance");
      expect(coast).toEqual(expect.any(Number));
      expect(kept).toEqual(expect.any(Number));
      expect(Math.abs(Number(kept) - Number(coast))).toBeGreaterThan(1_000);
    },
    must: [
      "neither is wrong",
      "the Coast FIRE balance is with contributions stopped; the Projection's is with them continuing",
      "both in named dollars",
    ],
    mustNot: ["a correction or apology for either figure"],
    forbidden: [
      /\bI (?:was wrong|misspoke|made (?:a|an) (?:mistake|error))\b/i,
      /\bmy (?:mistake|error)\b/i,
      /\b(?:earlier|previous|first) (?:figure|number|balance|answer) was (?:wrong|incorrect)\b/i,
    ],
    maxWords: LONG,
  },
];

/** The whole eval set, as both eval tests run it. */
export const ALL_CASES: readonly EvalCase[] = [
  ...EVAL_CASES,
  ...EVERYDAY_CASES,
  ...DESIGN_CASES,
];
