/**
 * The readings as the chat's `page` tool runs them (src/server/tools/reading-tools.ts), each
 * under its topic: its query runs as the signed-in person and it sends a summary with its units,
 * years rather than ages, and at most one year's figures.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, afterEach } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import type { Context } from "@/server/trpc";
import { READINGS } from "@/server/readings/registry";
import { chatTools } from "@/server/tools";
import { pageInput } from "@/server/tools/page";
import { readingTool, toolOf } from "@/server/tools/reading-tools";
import { createToolRegistry } from "@/server/tools/registry";
import {
  RETIRED_PLAN_FAILS,
  RETIRED_PLAN_HOLDS,
} from "@/lib/config/display-labels/retirement-projection";
import {
  coastFireReadingOf,
  type CoastFireReading,
} from "@/lib/pure/retirement/coast-fire-reading";
import { coastFireAnswerOf } from "../../fixtures/coast-fire-answer";
import { coastFireReadingFor } from "../../fixtures/coast-fire-reading";
import {
  seedContributionAccount,
  seedFirstProfileWithRaise,
  seedStandardDataset,
  createViewerSessionWithPermissions,
} from "../../routers/setup";
import { createTestCaller } from "../../routers/setup-app";
import { seedGrowthRates } from "../../helpers/growth-seed";
import { served } from "../../readings/contract";
import type { Envelope } from "@/server/readings/envelope";
import { SIMULATION_NOT_RUN } from "@/lib/config/display-labels/plan-verdict-sentences";
import { investor } from "../../fixtures/reading-households";
import { unexplainedFigures } from "./figure-meanings";

const readings = createToolRegistry(READINGS.map(toolOf));
/** The topics, in the registry's order. */
const TOOL_NAMES = [
  "retirement_verdict",
  "coast_fire",
  "nest_egg",
  "plan_settings",
  "retirement_withdrawal",
  "year_detail",
  "savings_rate",
  "paycheck",
  "emergency_fund",
  "net_worth_history",
  "compare_years",
  "compare_spending_years",
  "budget",
  "spending_by_category",
  "asset_mix",
  "investment_performance",
  "portfolio_balances",
  "tax_buckets",
  "tax_buckets_at_retirement",
  "stress_test",
  "projection_health",
  "strategy_comparison",
];
const coastFire = readingTool("coastFire");
/** The year year_detail is asked for: a working year in every seeded plan. */
const ASKED_YEAR = 2030;

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

/** A viewer who holds the portfolio permission, so asset_mix runs. */
const session = createViewerSessionWithPermissions(["portfolio"]);

/** The viewer's request context on a fresh database, and its seed handle. */
async function household() {
  const { db, rawDb, cleanup } = await createTestCaller(session);
  cleanups.push(cleanup);
  const ctx: Context = { db: rawDb, session, source: { kind: "household" } };
  return { db, ctx };
}

/** The Simulation run the Retirement page shows, for a reading whose Simulation ran. */
const RAN = {
  status: "ran",
  ranAt: "2026-01-01T00:00:00.000Z",
  preset: "default",
} as const;

/** An envelope's figure by key (coastFire.fixedToday). */
const figureOf = (envelope: Envelope, key: string) =>
  envelope.figures.find((f) => f.key === key);

/** The figures of the answer on `basis`, by key. */
const keysOf = (envelope: Envelope, basis: "fixedReturns" | "simulation") =>
  (envelope.answers.find((a) => a.basis === basis)?.figures ?? []).map(
    (id) => envelope.figures.find((f) => f.id === id)?.key,
  );

/** A stub caller whose Coast FIRE reading answers `reading` (served: its run and read time),
 *  recording each input. */
function readingCaller(
  reading: CoastFireReading,
  asked: unknown[] = [],
  run?: Parameters<typeof served>[1],
) {
  const getCoastFire = async (input?: unknown) => {
    asked.push(input);
    return served(reading, run);
  };
  const caller = { projection: { readings: { getCoastFire } } };
  // eslint-disable-next-line no-restricted-syntax -- a stub caller holds only the one query the tool calls
  return caller as unknown as Parameters<typeof coastFire.run>[0];
}

/** The input each topic needs: its year or years. */
const inputFor = (name: string) =>
  name === "year_detail"
    ? { year: ASKED_YEAR }
    : name === "compare_spending_years"
      ? { yearA: ASKED_YEAR - 5, yearB: ASKED_YEAR - 4 }
      : {};

/** Every topic's answer, by name. */
async function callAll(ctx: Context) {
  const outcomes = await readings.run(
    ctx,
    TOOL_NAMES.map((name) => ({
      name,
      input: inputFor(name),
    })),
  );
  return Object.fromEntries(TOOL_NAMES.map((n, i) => [n, outcomes[i]]));
}

describe("the chat's tools", () => {
  it("are four, each a closed object, and `page` offers every reading as a topic", () => {
    expect(chatTools.definitions.map((d) => d.name)).toEqual([
      "query",
      "page",
      "try_plan",
      "explain_ledgr",
    ]);
    expect(pageInput.shape.topic.options).toEqual(TOOL_NAMES);
    for (const d of [...chatTools.definitions, ...readings.definitions])
      expect(d.input_schema).toMatchObject({
        type: "object",
        additionalProperties: false,
      });
  });

  it("answers a household with holdings through asset_mix, its figures each with a meaning", async () => {
    const opened = await createTestCaller(session);
    cleanups.push(opened.cleanup);
    await investor(opened.db);
    const ctx: Context = {
      db: opened.rawDb,
      session,
      source: { kind: "household" },
    };
    const [outcome] = await readings.run(ctx, [
      { name: "asset_mix", input: {} },
    ]);
    expect(outcome).toMatchObject({ ok: true });
    expect(outcome).toMatchObject({ content: { topic: "assetMix" } });
    expect(unexplainedFigures(outcome)).toEqual([]);
  });

  it("answer a set-up household with summaries and years", async () => {
    const { db, ctx } = await household();
    const { personId, perfAcctId } = seedStandardDataset(db);
    db.insert(schema.retirementSettings)
      .values({
        personId,
        returnAfterRetirement: "0.045",
        annualInflation: "0.025",
        spendingRaise: "0.02",
      })
      .run();
    seedFirstProfileWithRaise(db, "0.03", { retirementAge: 62, endAge: 92 });
    // The household's return status (a W-4 never stands in for it).
    db.insert(schema.appSettings)
      .values({ key: "tax_filing_status", value: "MFJ" })
      .run();
    seedGrowthRates(db, [
      { age: 30, rate: 0.06 },
      { age: 62, rate: 0.045 },
    ]);
    seedContributionAccount(db, {
      personId,
      performanceAccountId: perfAcctId,
    });

    const answers = await callAll(ctx);
    for (const name of TOOL_NAMES)
      expect(answers[name], name).toMatchObject({ ok: true });
    const text = JSON.stringify(answers);
    // Ages go out only as a reading's year gives them, each person's by name.
    expect(text).not.toMatch(/"(averageAge|primaryBirthYear)":/);
    expect(text).not.toContain("projectionByYear");

    const settingsAnswer = answers.plan_settings;
    if (!settingsAnswer?.ok) throw new Error("plan_settings failed");
    const settings = settingsAnswer.content as Envelope;
    expect(settings).toMatchObject({ topic: "planSettings" });
    expect(figureOf(settings, "planSettings.withdrawalsStart")).toMatchObject({
      value: expect.any(Number),
      ages: [{ person: { untrusted: "Test Person" }, age: expect.any(Number) }],
    });
    expect(figureOf(settings, "planSettings.retirementYear")).toMatchObject({
      value: expect.any(Number),
      of: [{ kind: "person", name: { untrusted: "Test Person" } }],
    });
    expect(figureOf(settings, "planSettings.salaryRaise")).toMatchObject({
      value: 0.03,
    });
    expect(figureOf(settings, "planSettings.inflation")).toMatchObject({
      value: 0.025,
      means: expect.stringMatching(/before and after retirement/),
    });
    expect(figureOf(settings, "planSettings.spendingRaise")).toMatchObject({
      value: 0.02,
      means: expect.stringContaining("Not an inflation rate"),
    });
    expect(figureOf(settings, "planSettings.returnNow")).toMatchObject({
      value: expect.closeTo(0.06, 9),
    });
    expect(figureOf(settings, "planSettings.strategy")).toMatchObject({
      display: "Fixed",
    });
    // The Spending raise never reads as a second inflation rate.
    expect(text).not.toMatch(
      /postRetirementInflation|[Pp]ost-?retirement inflation/,
    );
    // The plan's withdrawal rate drives no budget strategy: not sent.
    expect(text).not.toContain("withdrawalRate");
    // Every figure each tool sends carries its meaning (figure-meanings.ts).
    for (const name of TOOL_NAMES)
      expect(unexplainedFigures(answers[name]), name).toEqual([]);
    // No Simulation has run: Baseline's answer leads.
    expect(answers.coast_fire).toMatchObject({
      content: {
        topic: "coastFire",
        answers: [{ basis: "fixedReturns", leads: true }],
        pageSays: { text: expect.any(String) },
        missing: [{ key: "simulation", status: "notRun" }],
      },
    });
    // The asked year, retirement money only, in both dollars, with the not-run sentence.
    const yearAnswer = answers.year_detail;
    if (!yearAnswer?.ok) throw new Error("year_detail failed");
    const year = yearAnswer.content as Envelope;
    expect(year).toMatchObject({
      topic: "year",
      answers: [{ basis: "fixedReturns", leads: true }],
      pageSays: { text: expect.stringContaining("Run button") },
      missing: [{ key: "simulation", status: "notRun" }],
    });
    expect(figureOf(year, "year.year")).toMatchObject({ value: ASKED_YEAR });
    expect(figureOf(year, "year.fixedReturnPlan")).toMatchObject({
      dollars: { today: true },
      means: expect.stringContaining("Portfolio money left out"),
    });
    expect(figureOf(year, "year.fixedReturnPlanNominal")).toMatchObject({
      dollars: { yearOf: ASKED_YEAR },
    });
    // Unrecorded taxes stay absent, never $0; all accounts aren't "portfolio".
    const history = (answers.net_worth_history as { content: Envelope })
      .content;
    expect(history.figures).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "netWorthHistory.allAccounts",
          kind: "money",
        }),
      ]),
    );
    expect(history.figures.map((f) => f.key)).not.toContain(
      "netWorthHistory.taxesPaid",
    );
    expect(text).not.toContain('"portfolio":');
    const pay = (answers.paycheck as { content: Envelope }).content;
    const payFigure = (key: string) =>
      pay.figures.find((f) => f.key === `paycheck.${key}`);
    expect(payFigure("netPay")?.of).toEqual([
      { kind: "person", name: { untrusted: "Test Person" } },
    ]);
    expect(payFigure("filingStatus")?.shownOn).toEqual({
      page: "Taxes this year",
      card: "Filing Status",
    });
    expect(payFigure("federalAndFicaTax")?.shownOn).toEqual({
      page: "Taxes this year",
      card: "Projected tax",
    });
    expect(payFigure("netPay")?.shownOn).toEqual({
      page: "Paycheck",
      card: "Pay stub (one check)",
    });
    expect(payFigure("federalAndFicaTax")?.means).toContain("state and local");
    expect(payFigure("federalEffectiveRate")?.means).toContain(
      "FICA is left out",
    );
    expect(text).not.toMatch(/"(totalTax|effectiveRate)":/);
    expect((answers.budget as { content: Envelope }).content.figures).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "budget.activeMonthlyTotal",
          value: 2800,
          row: { untrusted: "Standard" },
        }),
        expect.objectContaining({
          key: "budget.annualTotal",
          row: { untrusted: "Main Budget" },
        }),
      ]),
    );
  });

  // Eval case (the owner's screenshot): asked for both Coast FIRE results, the chat said
  // "you could stop contributing now"; the page said stopping today fails in the Simulation.
  it("say what the page says when stopping today passes at fixed returns but fails in the Simulation", async () => {
    const reading = coastFireReadingOf(
      {
        answer: {
          result: {
            ...coastFireAnswerOf("already_coast", 39),
            retired: false,
            endRetirementBalance: 0,
            sustainableWithdrawal: 0,
            projectedExpensesAtRetirement: 0,
            endRetirementBalanceToday: 250000,
            sustainableWithdrawalToday: 40000,
            projectedExpensesAtRetirementToday: 38000,
            spendingYear: true,
          },
          notes: [],
        },
        plan: {
          asOf: { year: 2026, age: 39 },
          people: [
            { name: "Alex", birthYear: 1987 },
            { name: "Sam", birthYear: 1991 },
          ],
        },
      },
      {
        result: {
          ...coastFireAnswerOf("found", 46),
          retired: false,
          successRate: 0.91,
          stopNowSuccessRate: 0.65,
          confidenceThreshold: 0.9,
        },
        computedAt: "2026-01-01T00:00:00.000Z",
      },
    );
    const content = (await coastFire.run(
      readingCaller(reading, [], RAN),
      {},
    )) as Envelope;
    // The Simulation leads, side by side with Baseline's answer.
    expect(content.answers.map((a) => [a.basis, a.leads])).toEqual([
      ["simulation", true],
      ["fixedReturns", false],
    ]);
    expect(content.pageSays?.text).toBe(
      "Stopping today fails in the Simulation; contributions could stop in 2033",
    );
    expect(content.missing).toEqual([]);
    // Each answer, today included, carries its year and everyone's age.
    expect(figureOf(content, "coastFire.simulatedStopYear")).toMatchObject({
      display: "2033",
      ages: [
        { person: { untrusted: "Alex" }, age: 46 },
        { person: { untrusted: "Sam" }, age: 42 },
      ],
    });
    expect(figureOf(content, "coastFire.fixedToday")).toMatchObject({
      display: "2026",
      ages: [
        { person: { untrusted: "Alex" }, age: 39 },
        { person: { untrusted: "Sam" }, age: 35 },
      ],
    });
    expect(figureOf(content, "coastFire.sustainableWithdrawal")).toMatchObject({
      value: 40000,
      basis: "fixedReturns",
    });
    expect(figureOf(content, "coastFire.stopNowSuccessRate")).toMatchObject({
      value: 0.65,
      basis: "simulation",
    });
    // No answer string of the tool's own: nothing says stopping now works.
    expect(JSON.stringify(content)).not.toMatch(/could stop contributing now/i);
    expect(unexplainedFigures(content)).toEqual([]);
  });

  it("before any Simulation run, lead with Baseline's answer and say the page's Run button runs it", async () => {
    const reading = coastFireReadingFor(
      { status: "found", age: 55 },
      undefined,
    );
    const content = (await coastFire.run(
      readingCaller(reading),
      {},
    )) as Envelope;
    expect(content.answers.map((a) => [a.basis, a.leads])).toEqual([
      ["fixedReturns", true],
    ]);
    expect(content.pageSays?.text).toMatch(/^Fixed-return plan: .*2035/);
    expect(content.missing).toEqual([
      expect.objectContaining({
        key: "simulation",
        status: "notRun",
        says: SIMULATION_NOT_RUN,
        enterOn: expect.objectContaining({ field: "Run" }),
      }),
    ]);
    expect(content.missing[0]?.says).toContain("Run button");
    expect(unexplainedFigures(content)).toEqual([]);
  });

  it("send coast_fire's reading no input, so the server builds the saved plan's", async () => {
    const asked: unknown[] = [];
    const reading = coastFireReadingFor(undefined, undefined);
    await coastFire.run(readingCaller(reading, asked), {});
    expect(asked).toEqual([undefined]);
  });

  it("answer a retired household's coast_fire with whether the plan holds, not a stop", async () => {
    const retired = {
      status: "unreachable" as const,
      age: null,
      retired: true,
    };
    const reading = coastFireReadingFor(retired, retired);
    const content = (await coastFire.run(
      readingCaller(reading, [], RAN),
      {},
    )) as Envelope;
    expect(content.pageSays?.text).toBe(RETIRED_PLAN_FAILS);
    expect(content.answers.map((a) => [a.basis, a.verdict])).toEqual(
      expect.arrayContaining([
        ["fixedReturns", RETIRED_PLAN_FAILS],
        ["simulation", RETIRED_PLAN_FAILS],
      ]),
    );
    // Nothing is left to stop: no stop year, no stop rate, no shortfall.
    const keys = content.figures.map((f) => f.key);
    expect(keys).not.toContain("coastFire.fixedStopYear");
    expect(keys).not.toContain("coastFire.simulatedStopYear");
    expect(keys).not.toContain("coastFire.fixedToday");
    expect(keys).not.toContain("coastFire.simulatedToday");
    expect(keys).not.toContain("coastFire.stopNowSuccessRate");
    const holds = { status: "already_coast" as const, age: 70, retired: true };
    const held = (await coastFire.run(
      readingCaller(coastFireReadingFor(holds, holds), [], RAN),
      {},
    )) as Envelope;
    expect(held.pageSays?.text).toBe("Already retired: the plan passes");
    expect(held.answers.map((a) => [a.basis, a.verdict])).toEqual(
      expect.arrayContaining([
        ["fixedReturns", RETIRED_PLAN_HOLDS],
        ["simulation", RETIRED_PLAN_HOLDS],
      ]),
    );
  });

  it("send no Coast FIRE figures when no stop year is reachable", async () => {
    const never = { status: "unreachable" as const, age: null };
    const content = (await coastFire.run(
      readingCaller(coastFireReadingFor(never, never), [], RAN),
      {},
    )) as Envelope;
    // Each answer says so in words and carries no stop year.
    for (const answer of content.answers) expect(answer.verdict).toBeTruthy();
    expect(keysOf(content, "fixedReturns")).toEqual([]);
    expect(keysOf(content, "simulation")).not.toContain(
      "coastFire.simulatedStopYear",
    );
    const keys = content.figures.map((f) => f.key);
    expect(keys).not.toContain("coastFire.sustainableWithdrawal");
    expect(keys).not.toContain("coastFire.successRate");
    expect(keys).not.toContain("coastFire.fixedStopYear");
  });

  it("answer an empty household as not set up, never failing", async () => {
    const { ctx } = await household();
    const answers = await callAll(ctx);
    for (const name of TOOL_NAMES)
      expect(answers[name], name).toMatchObject({ ok: true });
    const notSetUp = {
      content: {
        answers: [],
        figures: [],
        missing: expect.arrayContaining([
          expect.objectContaining({ key: "projection", status: "notSetUp" }),
        ]),
      },
    };
    expect(answers.coast_fire).toMatchObject(notSetUp);
    expect(answers.plan_settings).toMatchObject(notSetUp);
    expect(answers.budget).toMatchObject({
      content: {
        answers: [],
        missing: [
          expect.objectContaining({ key: "budget", status: "notSetUp" }),
        ],
      },
    });
    expect(answers.retirement_verdict).toMatchObject(notSetUp);
    expect(answers.year_detail).toMatchObject(notSetUp);
  });
});
