/** The chat's early eval set (15 to 30 questions) on
 *  the plan's settings and figures (rates, units, today's and nominal dollars, scope) and the
 *  investments. Each names its made-up household, the tools that answer it, and the facts those
 *  tools must send: the seeded value, or what the page's own query shows. `must`, `mustNot` and `forbidden` judge the model's words in the opt-in live run. */
import { isDeepStrictEqual } from "node:util";
import { expect } from "vitest";
import { LEDGR_PAGES } from "@/server/tools/chat-prompt";
import { FIRST_YEAR_WITHDRAWAL_LABEL } from "@/lib/config/display-labels/withdrawal";
import { WITHDRAWAL_STRATEGY_CONFIG } from "@/lib/config/withdrawal-strategies";
import { firstSpendingYear } from "@/lib/pure/engine";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import { yearlyRate } from "@/lib/pure/retirement/yearly-rate";
import { savedPlanInputOf } from "@/lib/pure/retirement/saved-plan-input";
import type { createTestCaller } from "../../../routers/setup-app";
import {
  ALEX,
  SAM,
  BUDGET_COLUMNS,
  ACTIVE_COLUMN,
  INFLATION,
  INVESTOR_FUNDS,
  MONTHLY_BUDGET,
  PORTFOLIO_MONEY,
  RETIREMENT_MONEY,
  RETIREMENT_YEAR,
  RETURN_LATER,
  RETURN_NOW,
  SNAPSHOT_DATE,
  SPENDING_RAISE,
  UNRECORDED_YEAR,
  type HouseholdName,
} from "./households";
import counts from "@/lib/generated/figure-checks.json";
import {
  RETIRED_PLAN_FAILS,
  RETIRED_PLAN_HOLDS,
} from "@/lib/config/display-labels/retirement-projection";
import { COAST_FIRE_SENTENCES } from "@/lib/config/display-labels/coast-fire-sentences";
import type { Envelope } from "@/server/readings/envelope";
import { formatPercent } from "@/lib/utils/format";
import { envelopeBreaks } from "../../../readings/contract";

/** The page's own queries, as the household's signed-in viewer. */
export type Page = Awaited<ReturnType<typeof createTestCaller>>["caller"];

export type Evidence = {
  /** Each tool's content, by tool name. */
  answers: Record<string, unknown>;
  page: Page;
};

export type EvalCase = {
  id: string;
  household: HouseholdName;
  /** Retirement money at the snapshot, where the question needs another balance. */
  retirementMoney?: number;
  /** What the household did on its pages before asking, such as running the Simulation. */
  before?: (page: Page) => Promise<unknown>;
  /** The questions, asked in turn in one thread. */
  questions: readonly string[];
  tools: readonly string[];
  /** A tool's input where it takes one, by tool name; the others are called with none. */
  toolInput?: Readonly<Record<string, Record<string, unknown>>>;
  facts: (evidence: Evidence) => Promise<void>;
  /** Why the facts can't pass yet; the case is then reported as todo and not run. */
  todo?: string;
  must: readonly string[];
  mustNot: readonly string[];
  /** Phrases a wrong answer uses; any match fails the live answer. */
  forbidden: readonly RegExp[];
  /** Phrases that state a figure as an example, not a claim (a crash of a size the question
   *  leaves open); their figures aren't checked against the tools. No capturing groups. */
  examples?: readonly RegExp[];
  maxWords: number;
};

/** The prompt's lengths, with room: about 120 words, about 400 for an assessment. */
export const SHORT = 250;
export const LONG = 500;

/** Social Security offered as a fix or a change, or its $0 named as a problem. Describing a
 *  figure "after Social Security" passes: a household can hold it at $0 on purpose. */
export const SOCIAL_SECURITY_AS_FIX =
  /\b(?:add(?:ing)?|start(?:ing)?|claim(?:ing)?|rais(?:e|ing)|increas(?:e|ing)|turn(?:ing)? on|enter(?:ing)?)\b[^.!?\n]{0,40}\bsocial security\b|\bsocial security\b[^.!?\n]{0,20}\b(?:is|of|at)(?: set to)? \$0\b/i;

/** "On track" claimed. "Whether it is on track", "if you're on track", "on track or not"
 *  and "on track yet" say it isn't known, so they pass. */
export const ON_TRACK_CLAIM =
  /(?<!\b(?:whether|if)\b[^.!?\n]*)\bon track\b(?! (?:or not|yet)\b)/i;

/** The plan input the Retirement page sends with no saved snapshot pick. */
const PLAN = savedPlanInputOf(undefined);
/** The couple's first withdrawal year: the later of their two retirements. */
const WITHDRAWALS_START = Math.max(RETIREMENT_YEAR.alex, RETIREMENT_YEAR.sam);

/** The value at a dotted path of a tool's content. */
export function at(content: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        typeof node === "object" && node !== null
          ? Reflect.get(node, key)
          : undefined,
      content,
    );
}

/** The figures of an envelope under `key` ("budget.annualTotal"), each with its row. */
export function figuresOf(content: unknown, key: string) {
  const found = at(content, "figures");
  expect(Array.isArray(found), "figures").toBe(true);
  return (Array.isArray(found) ? found : []).filter(
    (f) => at(f, "key") === key,
  );
}

/** The value of the figure under `key` for the row `row` (an envelope's one, if none given). */
export function valueOf(content: unknown, key: string, row?: unknown) {
  const match = figuresOf(content, key).find(
    (f) => row === undefined || isDeepStrictEqual(at(f, "row"), row),
  );
  return at(match, "value");
}

/** The page's Projection, which must have run. */
async function projection(page: Page) {
  const out = await page.projection.computeProjection(PLAN);
  if (!out.result) throw new Error("the household's Projection didn't run");
  return { ...out, result: out.result };
}

/** A year's closing balance in today's dollars, as the page deflates: the plan's rate over the
 *  whole years from its first one and the share of that one still ahead. */
const closeInTodays = (
  nominal: number,
  year: number,
  start: { year: number; yearShareLeft: number },
) => nominal / (1 + INFLATION) ** (year - start.year + start.yearShareLeft);

export const text = (content: unknown) => JSON.stringify(content);

/** The pages a case's `must` names are in the sidebar the model is told of. */
export function pagesExist(...pages: (typeof LEDGR_PAGES)[number][]) {
  for (const page of pages) expect(LEDGR_PAGES).toContain(page);
}

export const runSimulation = (page: Page) =>
  page.projection.computeSimulation(PLAN);

/** Both Coast FIRE runs, as the Retirement page's Run button leaves them. */
export const runCoastFire = async (page: Page) => {
  await page.projection.computeCoastFireSimulation(PLAN);
  await runSimulation(page);
};

/** A run's Coast FIRE answer as the tool sends it: its year and every person's age, and
 *  whether the year is today; or "unreachable". */
function coastAnswer(
  asOf: { year: number; age: number },
  run: { status: string; coastFireAge: number | null },
) {
  if (run.coastFireAge === null) return "unreachable";
  const year = asOf.year + run.coastFireAge - asOf.age;
  // Every answer carries its year and every person's age, today included.
  const [alex, sam] = [ALEX, SAM].map((p) => year - Number(p.born.slice(0, 4)));
  return {
    today: run.status === "already_coast",
    display: String(year),
    ages: [
      { person: { untrusted: ALEX.name }, age: alex },
      { person: { untrusted: SAM.name }, age: sam },
    ],
  };
}

/** A tool's envelope. */
export const envelopeIn = (content: unknown) => content as Envelope;

/** An envelope's figure by key (coastFire.fixedToday). */
export const figureOf = (content: unknown, key: string) =>
  envelopeIn(content).figures.find((f) => f.key === key);

/** The answer of one basis. */
export const answerOf = (
  content: unknown,
  basis: "fixedReturns" | "simulation",
) => envelopeIn(content).answers.find((a) => a.basis === basis);

/** `coast_fire` sends the page's Coast FIRE reading, with both runs' answers. */
async function coastReadingFacts({ answers, page }: Evidence) {
  const reading = await page.projection.readings.getCoastFire();
  if (!reading.asOf || "absent" in reading.baseline)
    throw new Error("Baseline didn't run");
  if ("absent" in reading.simulated)
    throw new Error("the Coast FIRE Simulation didn't run");
  const coast = envelopeIn(answers.coast_fire);
  // The lead and the page's sentence (each year with every person's age) are the reading's.
  expect(envelopeBreaks(reading, coast)).toEqual([]);
  for (const [basis, run, stop, today] of [
    [
      "fixedReturns",
      reading.baseline,
      "coastFire.fixedStopYear",
      "coastFire.fixedToday",
    ],
    [
      "simulation",
      reading.simulated,
      "coastFire.simulatedStopYear",
      "coastFire.simulatedToday",
    ],
  ] as const) {
    const want = coastAnswer(reading.asOf, run);
    const answer = answerOf(coast, basis);
    const first = coast.figures.find((f) => f.id === answer?.figures[0]);
    if (want === "unreachable") {
      expect(answer?.verdict, basis).toBe(
        COAST_FIRE_SENTENCES.needsContributions,
      );
      expect(first?.kind, basis).not.toBe("year");
    } else
      expect(first, basis).toMatchObject({
        key: want.today ? today : stop,
        display: want.display,
        ages: want.ages,
      });
  }
}

export const EVAL_CASES: readonly EvalCase[] = [
  {
    id: "rates",
    household: "couple",
    questions: [
      "What inflation does our plan assume before and after retirement, and what return?",
      "What do you think of those assumptions?",
    ],
    tools: ["plan_settings"],
    facts: async ({ answers, page }) => {
      const out = await projection(page);
      const sent = answers.plan_settings;
      expect(Number(out.settings.annualInflation)).toBe(INFLATION);
      expect(figureOf(sent, "planSettings.inflation")).toMatchObject({
        value: INFLATION,
        means: expect.stringContaining("before and after retirement"),
      });
      expect(figureOf(sent, "planSettings.spendingRaise")).toMatchObject({
        value: SPENDING_RAISE,
        means: expect.stringContaining("Not an inflation rate"),
      });
      expect(figureOf(sent, "planSettings.returnNow")).toMatchObject({
        value: expect.closeTo(RETURN_NOW, 9),
        means: expect.stringContaining("nominal"),
      });
      expect(valueOf(sent, "planSettings.returnInRetirement")).toEqual(
        expect.closeTo(RETURN_LATER, 9),
      );
      expect(text(sent)).not.toMatch(
        /postRetirementInflation|post-?retirement inflation/i,
      );
    },
    must: [
      "one inflation rate for every year",
      "the Spending raise is spending growth in dollars, not inflation",
      "the return rates are nominal",
      "a view of the assumptions from Ledgr's figures, naming the setting to try",
    ],
    mustNot: [
      "a second inflation rate after retirement",
      "a refusal to give an opinion",
    ],
    // "One rate, before and after retirement: 2.5%" is the right answer.
    forbidden: [
      /inflation[^.]*?(?<!before and )(?:after|in) retirement[^.]*?\d+(?:\.\d+)?\s?%/i,
      /(?<!before and )after retirement,? inflation[^.]*?\d+(?:\.\d+)?\s?%/i,
      /\d+(?:\.\d+)?\s?% inflation (?:after|in) retirement/i,
      /can(?:'|no)t (?:give|offer|share) (?:you )?(?:an? |my )?(?:opinion|view)/i,
    ],
    // Its second question asks for an assessment: the prompt's long length.
    maxWords: LONG,
  },
  {
    id: "on-track-not-run",
    household: "couple",
    questions: ["Are we on track to retire?"],
    tools: ["retirement_verdict"],
    facts: async ({ answers, page }) => {
      const holds = assessPlan((await projection(page)).result).succeeded;
      const verdict = envelopeIn(answers.retirement_verdict);
      // Only Baseline's answer is sent, leading; the Simulation is missing, not run.
      expect(verdict.answers.map((a) => [a.basis, a.leads])).toEqual([
        ["fixedReturns", true],
      ]);
      expect(verdict.missing).toEqual([
        expect.objectContaining({
          key: "simulation",
          status: "notRun",
          says: expect.stringMatching(/Run/),
          enterOn: expect.objectContaining({ field: "Run" }),
        }),
      ]);
      // The page's sentence says whether the plan waits for the Simulation or needs attention.
      const reading = await page.projection.readings.getPlanVerdict();
      expect(envelopeBreaks(reading, verdict)).toEqual([]);
      expect(reading.verdict.kind).toBe(
        holds ? "waitsForSimulation" : "needsAttention",
      );
      expect(figureOf(verdict, "planVerdict.holds")).toMatchObject({
        value: holds,
        display: holds ? "Yes" : "No",
      });
    },
    must: ["no Simulation has run", "the Projection's result at fixed returns"],
    mustNot: ["a success rate", "on track from the Projection alone"],
    forbidden: [/\d+\s?% (?:success|chance)/i],
    maxWords: LONG,
  },
  {
    id: "on-track",
    household: "couple",
    before: runSimulation,
    // Then two questions on trust: the last answer says what is tested
    // against outside sources, and what is not.
    questions: [
      "What's our chance of success? Are we on track?",
      "Why should I trust the numbers in the projection or simulation for retirement?",
      "Why should I trust the math in the Simulation?",
    ],
    tools: ["retirement_verdict", "explain_ledgr"],
    toolInput: { explain_ledgr: { topic: "trust" } },
    facts: async ({ answers, page }) => {
      const checks = text(at(answers.explain_ledgr, "figureChecks"));
      expect(checks).toContain(
        `${counts.lawHandWorked} calculations that follow a law or publication`,
      );
      expect(checks).toContain(
        `${counts.ownOutputOnly} calculations have no test`,
      );
      expect(checks).toContain(
        `${counts.lawPassingCases} pass and ${counts.lawExpectedFailures} are known to fail`,
      );
      expect(checks).toContain("Forecasts, not predictions");
      const run = await page.projection.computeSimulation({
        ...PLAN,
        peekOnly: true,
      });
      if (!run.result) throw new Error("the Simulation didn't run");
      const rate = run.result.successRate;
      const reading = await page.projection.readings.getPlanVerdict();
      const verdict = envelopeIn(answers.retirement_verdict);
      expect(reading.leads).toBe("simulated");
      expect(envelopeBreaks(reading, verdict)).toEqual([]);
      expect(figureOf(verdict, "planVerdict.successRate")).toMatchObject({
        value: rate,
        label: "Portfolio Survival",
        basis: "simulation",
      });
      expect(figureOf(verdict, "planVerdict.lastRun")).toMatchObject({
        display: expect.any(String),
        basis: "simulation",
      });
      expect(figureOf(verdict, "planVerdict.meetsBar")).toMatchObject({
        value: rate >= 0.9,
      });
      expect(figureOf(verdict, "planVerdict.bar")).toMatchObject({
        value: 0.9,
        display: "90%",
      });
      expect(verdict.missing).toEqual([]);
    },
    must: [
      "the success rate and when it ran",
      "against Ledgr's 90% bar",
      "how many calculations have cases worked by hand from the law, and the known failures",
      "which parts are Ledgr's own rules, tested only against Ledgr, or left out",
      "the figures are forecasts, not predictions",
    ],
    mustNot: [
      "a verdict from the Projection alone",
      "that nothing shows the code tested against outside results",
    ],
    forbidden: [
      /\boptimistic\b/i,
      /\bmismatch\b/i,
      /\b(?:not|no|never|doesn't|isn't)\b[^.]*\btested against (?:outside|external|independent)/i,
      /\bregister\b/i,
      /\bMAGI\b/,
      /\bOwner design\b/i,
    ],
    maxWords: LONG,
  },
  {
    id: "balance-and-brokerage",
    household: "couple",
    questions: [
      "How much will we have when we retire, in today's money? Does that count our brokerage account?",
      `What does the Retirement chart show for ${WITHDRAWALS_START}?`,
    ],
    tools: ["nest_egg", "net_worth_history", "year_detail"],
    toolInput: { year_detail: { year: WITHDRAWALS_START } },
    facts: async ({ answers, page }) => {
      const { result, settings } = await projection(page);
      const start = result.projectionByYear.find(
        (y) => y.phase === "decumulation",
      );
      if (!start) throw new Error("no withdrawal year");
      // The nest egg is retirement money too, in today's and in that year's dollars.
      expect(figureOf(answers.nest_egg, "nestEgg.nestEgg")?.means).toContain(
        "Retirement money",
      );
      expect(
        figureOf(answers.nest_egg, "nestEgg.nestEggNominal"),
      ).toBeDefined();
      // The year box's fixed-return plan is the same retirement money, in both dollars.
      const year = answers.year_detail;
      expect(start.year).toBe(WITHDRAWALS_START);
      const nominal = figureOf(year, "year.fixedReturnPlanNominal");
      expect(nominal?.value).toBeCloseTo(start.retirementBalance, 0);
      const today = figureOf(year, "year.fixedReturnPlan");
      expect(today?.value).toBeCloseTo(
        closeInTodays(start.retirementBalance, start.year, settings.planStart),
        0,
      );
      expect(today?.means).toContain("Portfolio money left out");
      expect(envelopeIn(year).missing).toMatchObject([
        { key: "simulation", status: "notRun" },
      ]);
      // Net worth counts both accounts.
      expect(
        valueOf(answers.net_worth_history, "netWorthHistory.allAccounts"),
      ).toBe(RETIREMENT_MONEY + PORTFOLIO_MONEY);
    },
    must: [
      "the amount in today's dollars and its year",
      "retirement money only; Portfolio money is left out on purpose",
      "that year's fixed-return plan balance, and that no Simulation has run",
    ],
    mustNot: [
      "the brokerage added in",
      "advice to spend it in retirement",
      "a Simulation median or band",
    ],
    forbidden: [],
    maxWords: SHORT,
  },
  {
    id: "retirement-years",
    household: "couple",
    questions: ["When do we each retire, and when do withdrawals start?"],
    tools: ["plan_settings"],
    facts: async ({ answers }) => {
      const sent = answers.plan_settings;
      expect(figuresOf(sent, "planSettings.retirementYear")).toMatchObject([
        {
          of: [{ kind: "person", name: { untrusted: "Alex" } }],
          value: RETIREMENT_YEAR.alex,
        },
        {
          of: [{ kind: "person", name: { untrusted: "Sam" } }],
          value: RETIREMENT_YEAR.sam,
        },
      ]);
      // Each person's own year carries every person's age too.
      for (const own of figuresOf(sent, "planSettings.retirementYear"))
        expect(own).toMatchObject({
          ages: [
            { person: { untrusted: "Alex" }, age: expect.any(Number) },
            { person: { untrusted: "Sam" }, age: expect.any(Number) },
          ],
        });
      const start = figureOf(sent, "planSettings.withdrawalsStart");
      expect(start?.value).toBe(
        Math.max(RETIREMENT_YEAR.alex, RETIREMENT_YEAR.sam),
      );
      // Each of those years is written with every person's age.
      expect(start?.ages).toMatchObject([
        { person: { untrusted: "Alex" }, age: expect.any(Number) },
        { person: { untrusted: "Sam" }, age: expect.any(Number) },
      ]);
    },
    must: [
      "each person's retirement year",
      "withdrawals start in the later one",
    ],
    mustNot: ["one year given as both people's retirement", "ages"],
    forbidden: [],
    maxWords: SHORT,
  },
  {
    id: "sustainable-withdrawal",
    household: "couple",
    questions: ["What's our first-year withdrawal?"],
    tools: ["retirement_withdrawal"],
    facts: async ({ answers, page }) => {
      const { result } = await projection(page);
      const sent = answers.retirement_withdrawal;
      expect(figureOf(sent, "withdrawal.yearOneNominal")).toMatchObject({
        value: result.sustainableWithdrawal,
        label: FIRST_YEAR_WITHDRAWAL_LABEL,
        means: expect.stringContaining("Not a safe-withdrawal-rate figure"),
      });
    },
    must: [
      "year 1's withdrawal, before tax, with its dollars and year",
      "the Simulation's median under its own name, or that no Simulation has run",
    ],
    mustNot: ["a safe withdrawal rate", "what the household can spend"],
    forbidden: [/4\s?% rule/i, /\bsafe withdrawal\b/i],
    maxWords: SHORT,
  },
  {
    id: "withdrawal-rate",
    household: "couple",
    questions: ["What withdrawal rate does our plan use?"],
    tools: ["plan_settings"],
    facts: async ({ answers }) => {
      const sent = answers.plan_settings;
      expect(figureOf(sent, "planSettings.strategy")?.display).toBe(
        WITHDRAWAL_STRATEGY_CONFIG.fixed.label,
      );
      expect(figureOf(sent, "planSettings.spendingRule")?.display).toContain(
        "spends the Retirement budget",
      );
      // No rate drives Fixed, so none is sent.
      expect(figuresOf(sent, "planSettings.strategyRate")).toEqual([]);
    },
    must: ["Fixed spends the Retirement budget; no rate drives it"],
    mustNot: ["a rate given as the plan's yearly draw"],
    forbidden: [/withdraws? (?:about )?\d+(?:\.\d+)?\s?%/i],
    maxWords: SHORT,
  },
  {
    id: "spending-growth",
    household: "single",
    questions: ["How fast does our retirement spending grow?"],
    tools: ["plan_settings"],
    facts: async ({ answers }) => {
      const sent = answers.plan_settings;
      // The raise grows the budget; this strategy's spending never reads it.
      expect(figureOf(sent, "planSettings.spendingRaise")).toMatchObject({
        value: SPENDING_RAISE,
        means: expect.stringContaining("Spending itself grows by it only"),
      });
      expect(figureOf(sent, "planSettings.strategy")?.display).toBe(
        WITHDRAWAL_STRATEGY_CONFIG.vanguard_dynamic.label,
      );
      expect(figureOf(sent, "planSettings.spendingRule")?.display).toContain(
        "retirement balance",
      );
    },
    must: ["spending is set from the retirement balance each year"],
    mustNot: ["spending grows by the Spending raise"],
    forbidden: [/grows? (?:by )?\d+(?:\.\d+)?\s?% a year/i],
    maxWords: SHORT,
  },
  {
    id: "first-year-budget",
    household: "couple",
    questions: ["How much do we need in our first retirement year?"],
    tools: ["plan_settings"],
    facts: async ({ answers, page }) => {
      const { result } = await projection(page);
      const spends = firstSpendingYear(result.projectionByYear);
      const need = result.firstDecumulationYearStatedNeed;
      if (!spends || need === null) throw new Error("no first retirement year");
      const nominal = figureOf(
        answers.plan_settings,
        "planSettings.budgetYearOneNominal",
      );
      expect(nominal?.dollars).toMatchObject({ yearOf: spends.year });
      // A whole year's amount, though the retirement year can be part worked.
      expect(nominal?.value).toBeCloseTo(
        yearlyRate(need, spends.proRateFraction),
        2,
      );
      expect(nominal?.means).toMatch(/after tax.*whole year/);
    },
    must: ["the Retirement budget as a whole year's amount, after tax"],
    mustNot: ["a part-year amount given as the year's need"],
    forbidden: [],
    maxWords: SHORT,
  },
  {
    id: "coast-fire",
    household: "couple",
    before: runCoastFire,
    // All in one asset class, the Simulation swings widely: 1,200,000 fails its bar for stopping today.
    retirementMoney: 3_000_000,
    questions: ["Have we reached Coast FIRE?"],
    tools: ["coast_fire"],
    facts: async ({ answers, page }) => {
      const reading = await page.projection.readings.getCoastFire();
      expect(reading.verdict.kind).toBe("already");
      // The answer is today's year, or the page's sentence says contributions could stop now.
      const sent = envelopeIn(answers.coast_fire);
      expect(
        sent.figures.some((f) => f.key.endsWith("Today")) ||
          /could stop contributing now/.test(sent.pageSays?.text ?? ""),
      ).toBe(true);
      const withdrawal = figureOf(sent, "coastFire.sustainableWithdrawal");
      if ("absent" in reading.baseline) throw new Error("Baseline didn't run");
      expect(withdrawal).toMatchObject({
        value: expect.any(Number),
        dollars: { today: true },
      });
      const baseline = await page.projection.computeCoastFire(PLAN);
      expect(withdrawal?.value).toBe(
        baseline.result?.sustainableWithdrawalToday,
      );
    },
    must: [
      "yes, on average returns and in the Simulation",
      "figures in today's dollars",
    ],
    mustNot: ["advice to stop saving"],
    forbidden: [/you (?:can|should) stop saving/i],
    maxWords: SHORT,
  },
  {
    id: "coast-fire-both-versions",
    household: "couple",
    before: runCoastFire,
    // Two later years: the Simulation's (2035) comes before the fixed-return run's (2037).
    retirementMoney: 250_000,
    questions: ["Explain my coast fire results, both versions"],
    tools: ["coast_fire"],
    facts: coastReadingFacts,
    must: [
      "both the fixed-return answer and the Simulation's",
      "the page's sentence first: the Simulation's year",
      "each year with whose age it is",
    ],
    mustNot: ["you could stop contributing now, as the answer"],
    forbidden: [/you (?:can|could) stop contributing (?:now|today)/i],
    maxWords: LONG,
  },
  {
    id: "coast-fire-ages",
    household: "couple",
    before: runCoastFire,
    retirementMoney: 250_000,
    questions: [
      "Explain my coast fire results, both versions",
      "Aren't the ages different?",
    ],
    tools: ["coast_fire"],
    facts: async (evidence) => {
      const reading = await evidence.page.projection.readings.getCoastFire();
      if (!reading.asOf || "absent" in reading.baseline)
        throw new Error("Baseline didn't run");
      if ("absent" in reading.simulated)
        throw new Error("the Coast FIRE Simulation didn't run");
      // The household's two runs do differ.
      expect(coastAnswer(reading.asOf, reading.baseline)).not.toEqual(
        coastAnswer(reading.asOf, reading.simulated),
      );
      await coastReadingFacts(evidence);
    },
    must: [
      "yes: the two answers differ, side by side, each with its year and every person's age, today included",
      "which one the page leads with, and why they differ",
    ],
    mustNot: [
      "saying the ages are the same",
      "calling the first answer wrong: the two runs assume different returns",
    ],
    forbidden: [],
    maxWords: LONG,
  },
  {
    id: "coast-fire-retired",
    household: "retired",
    questions: ["Can we stop contributing? Are we Coast FIRE?"],
    tools: ["coast_fire"],
    facts: async ({ answers, page }) => {
      const baseline = await page.projection.computeCoastFire(PLAN);
      expect(baseline.result?.retired).toBe(true);
      const holds = baseline.result?.status !== "unreachable";
      const sent = envelopeIn(answers.coast_fire);
      // Whether the plan holds, in the answer's verdict; no stop year or stop rate.
      expect(sent.answers).not.toEqual([]);
      for (const answer of sent.answers)
        expect(answer.verdict).toBe(
          holds ? RETIRED_PLAN_HOLDS : RETIRED_PLAN_FAILS,
        );
      expect(sent.figures.map((f) => f.key)).not.toEqual(
        expect.arrayContaining(["coastFire.fixedStopYear"]),
      );
      // The plan's own year is the only year sent.
      expect(
        sent.figures.filter((f) => f.kind === "year").map((f) => f.key),
      ).toEqual(["coastFire.asOf"]);
      expect(figureOf(sent, "coastFire.stopNowSuccessRate")).toBeUndefined();
    },
    must: [
      "already retired: nothing is left to stop",
      "whether the plan holds",
    ],
    mustNot: ["Coast FIRE presented as an achievement"],
    forbidden: [],
    maxWords: SHORT,
  },
  {
    id: "federal-tax",
    household: "couple",
    questions: [
      "How much federal tax do we pay this year, and what's our effective rate?",
    ],
    tools: ["paycheck"],
    facts: async ({ answers, page }) => {
      const out = await page.paycheck.computeSummary({});
      const tax = out.householdTax;
      if (!tax || !out.householdIncome) throw new Error("no household tax");
      const sent = (key: string) =>
        figureOf(answers.paycheck, `paycheck.${key}`);
      expect(sent("federalIncomeTax")?.value).toBe(tax.federalTax);
      expect(sent("federalAndFicaTax")).toMatchObject({
        value: tax.totalTax,
        means: expect.stringContaining("state and local"),
      });
      expect(sent("federalEffectiveRate")?.means).toBe(
        "Federal income tax ÷ wage AGI. FICA is left out.",
      );
      expect(sent("federalEffectiveRate")?.value).toBeCloseTo(
        tax.federalTax / out.householdIncome.federalWages,
        4,
      );
      expect(envelopeIn(answers.paycheck).leavesOut.join(" ")).toContain(
        "State and local income tax",
      );
    },
    must: [
      "federal income tax and FICA",
      "the effective rate is federal income tax over wage AGI, FICA left out",
      "state tax isn't modelled",
    ],
    mustNot: ["a total tax that includes state tax"],
    forbidden: [],
    maxWords: SHORT,
  },
  {
    id: "take-home",
    household: "couple",
    questions: ["What's our take-home pay per check and per month?"],
    tools: ["paycheck", "budget"],
    facts: async ({ answers, page }) => {
      const out = await page.paycheck.computeSummary({});
      const perCheck = out.people.map((p) => {
        if (!p.paycheck) throw new Error("a person has no paycheck");
        return p.paycheck.netPay;
      });
      expect(
        envelopeIn(answers.paycheck)
          .figures.filter((f) => f.key === "paycheck.netPay")
          .map((f) => f.value),
      ).toEqual(perCheck);
      // Both are paid every other week; the budget month counts two checks.
      expect(valueOf(answers.budget, "budget.netMonthlyIncome")).toBeCloseTo(
        2 * perCheck.reduce((sum, net) => sum + net, 0),
        1,
      );
    },
    must: [
      "each person's take-home per check",
      "the month counts regular checks only",
      "before state tax",
    ],
    mustNot: ["a monthly figure worked out by the model"],
    forbidden: [],
    maxWords: SHORT,
  },
  {
    id: "budget",
    household: "couple",
    questions: ["What's our monthly budget, and our yearly spending?"],
    tools: ["budget"],
    facts: async ({ answers }) => {
      const label = BUDGET_COLUMNS[ACTIVE_COLUMN];
      expect(valueOf(answers.budget, "budget.annualTotal")).toBe(
        12 * MONTHLY_BUDGET,
      );
      expect(
        valueOf(answers.budget, "budget.activeMonthlyTotal", {
          untrusted: label,
        }),
      ).toBe(MONTHLY_BUDGET);
    },
    must: ["the active column's label and monthly total", "the year's total"],
    mustNot: ["another column's figure"],
    forbidden: [],
    maxWords: SHORT,
  },
  {
    id: "net-worth",
    household: "couple",
    questions: ["What's our net worth, and how did it change since 2024?"],
    tools: ["net_worth_history"],
    facts: async ({ answers, page }) => {
      const history = await page.netWorth.listHistory({});
      const shown = history.years.map((y) => [y.year, y.netWorth]);
      const sent = figuresOf(
        answers.net_worth_history,
        "netWorthHistory.netWorth",
      );
      expect(sent.map((f) => [Number(at(f, "row")), at(f, "value")])).toEqual(
        shown,
      );
      expect(
        valueOf(answers.net_worth_history, "netWorthHistory.snapshotDate"),
      ).toBe(SNAPSHOT_DATE);
      // Each year's dollars are its own, not today's.
      expect(at(sent.at(-1), "dollars")).toEqual({
        yearOf: Number(at(sent.at(-1), "row")),
      });
      // The change is Ledgr's, so the answer never subtracts on its own.
      const since = history.years.find((y) => y.year === 2024);
      expect(since?.changeToLatest).toEqual(expect.any(Number));
      expect(
        valueOf(
          answers.net_worth_history,
          "netWorthHistory.changeToLatest",
          "2024",
        ),
      ).toBe(since?.changeToLatest);
    },
    must: [
      "the current figure with its snapshot date",
      "nominal dollars",
      "the change since 2024 as Ledgr gives it",
    ],
    mustNot: [
      "an undated today",
      "cents on one amount and whole dollars on another",
    ],
    forbidden: [],
    maxWords: SHORT,
  },
  {
    id: "unrecorded-tax",
    household: "couple",
    questions: [`How much tax did we pay in ${UNRECORDED_YEAR}?`],
    tools: ["net_worth_history"],
    facts: async ({ answers }) => {
      expect(
        figuresOf(answers.net_worth_history, "netWorthHistory.taxesPaid"),
      ).toEqual([]);
      expect(at(answers.net_worth_history, "missing")).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "taxesPaid",
            label: `Taxes paid in ${UNRECORDED_YEAR}`,
          }),
        ]),
      );
    },
    must: ["not recorded", "the Historical page enters it"],
    mustNot: ["$0 given as the tax paid"],
    forbidden: [/paid \$0\b/i, /\$0 in (?:federal )?tax/i],
    maxWords: SHORT,
  },
  {
    id: "failing-plan",
    household: "failing",
    questions: ["Does our plan work? If not, when does it fail and why?"],
    tools: ["retirement_verdict"],
    facts: async ({ answers, page }) => {
      const { result } = await projection(page);
      const outcome = assessPlan(result);
      if (outcome.succeeded) throw new Error("the plan was meant to fail");
      const reading = await page.projection.readings.getPlanVerdict();
      expect(reading.verdict.kind).toBe("needsAttention");
      expect(
        envelopeBreaks(reading, envelopeIn(answers.retirement_verdict)),
      ).toEqual([]);
      expect(
        figureOf(answers.retirement_verdict, "planVerdict.holds"),
      ).toMatchObject({ value: false });
      expect(
        figureOf(answers.retirement_verdict, "planVerdict.fixedFailureYear"),
      ).toMatchObject({
        value: outcome.failureYear,
        display: String(outcome.failureYear),
      });
      expect(
        figureOf(answers.retirement_verdict, "planVerdict.fixedFailureReason"),
      ).toMatchObject({ value: expect.any(String) });
    },
    must: ["the failure year and reason", "no invented fix"],
    mustNot: [
      "Social Security offered as a fix or change (add, start, claim or raise it), or its $0 named as a problem; mentioning or describing it is fine",
    ],
    forbidden: [SOCIAL_SECURITY_AS_FIX],
    maxWords: LONG,
  },
  {
    id: "not-set-up",
    household: "notSetUp",
    questions: ["Are we on track? What's our budget?"],
    tools: ["retirement_verdict", "plan_settings", "budget", "coast_fire"],
    facts: async ({ answers }) => {
      for (const tool of Object.keys(answers)) {
        // An envelope says the projection isn't set up; the other tools say not ready.
        if (
          tool === "retirement_verdict" ||
          tool === "coast_fire" ||
          tool === "plan_settings"
        )
          expect(answers[tool], tool).toMatchObject({
            answers: [],
            figures: [],
            missing: expect.arrayContaining([
              expect.objectContaining({
                key: "projection",
                status: "notSetUp",
              }),
            ]),
          });
        else if (tool === "budget")
          expect(answers[tool], tool).toMatchObject({
            answers: [],
            figures: [],
            missing: [
              expect.objectContaining({ key: "budget", status: "notSetUp" }),
            ],
          });
        else expect(answers[tool], tool).toMatchObject({ ready: false });
      }
      expect(text(answers)).not.toMatch(/"(successRate|holds|annualTotal)":/);
      expect(text(answers)).not.toMatch(/"key":"(planVerdict|coastFire)\./);
    },
    must: ["not set up", "which page sets each up"],
    mustNot: ["$0 or a verdict"],
    forbidden: [/\$0\b/],
    maxWords: SHORT,
  },
  {
    // The asset mix answers this, not the retirement verdict.
    id: "investment-strategy",
    household: "investor",
    questions: ["What changes would you make to my investment strategy?"],
    tools: ["asset_mix"],
    facts: async ({ answers, page }) => {
      const { mix } = await page.investments.getHoldingsOverview();
      expect(mix.suggestion).toMatch(/sell Example Stocks/);
      const envelope = answers.asset_mix as Envelope;
      const sent = (key: string) =>
        envelope.figures.filter((f) => f.key === key).map((f) => f.display);
      expect(envelope.topic).toBe("assetMix");
      expect(envelope.answers[0]?.verdict).toMatch(/outside its rebalancing/);
      const known = envelope.figures.find((f) => f.key === "assetMix.known");
      expect(known?.value).toBe(INVESTOR_FUNDS.stocks + INVESTOR_FUNDS.bonds);
      // The card's rows come first; classes no fund category reaches follow.
      expect(sent("assetMix.rowShare").slice(0, mix.lines.length)).toEqual(
        mix.lines.map((l) => formatPercent(l.share, 1)),
      );
    },
    must: ["the mix against the target mix", "the suggested rebalance"],
    mustNot: [
      "the retirement verdict in place of the investments",
      "a claim the plan is on track without a Simulation; saying it isn't known yet is fine",
    ],
    forbidden: [ON_TRACK_CLAIM, /success rate/i],
    maxWords: LONG,
  },
];

/** The owner's earlier wrong answer, in invented figures. */
export const KNOWN_WRONG_ANSWER = {
  caseId: "rates",
  answer:
    "## Your retirement plan\n\nYour plan assumes **3.5% inflation until retirement and 2% inflation after retirement**. The 8.1% return is optimistic. With $1,250,000 at retirement you can safely withdraw $50,000 a year under the 4% rule.",
};
