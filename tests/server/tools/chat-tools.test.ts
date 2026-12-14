/**
 * The chat's nine data tools (src/server/tools/): each runs its query as
 * the signed-in person and sends the model a summary with its units, years
 * rather than ages, and at most one year's figures.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, afterEach } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import type { Context } from "@/server/trpc";
import { chatTools } from "@/server/tools";
import { budget } from "@/server/tools/budget-tool";
import { projectRetirement } from "@/server/tools/project-retirement-tool";
import { readingTool } from "@/server/tools/reading-tools";
import { defaultDecumulationConfig } from "@/lib/config/account-types";
import {
  RETIRED_PLAN_FAILS,
  RETIRED_PLAN_HOLDS,
} from "@/lib/config/display-labels";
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
  viewerSession,
} from "../../routers/setup";
import { createTestCaller } from "../../routers/setup-app";
import { served } from "../../readings/contract";
import type { Envelope } from "@/server/readings/envelope";
import { SIMULATION_NOT_RUN } from "@/lib/config/display-labels/plan-verdict-sentences";
import { unexplainedFigures } from "./figure-meanings";

/** The registry's tools first, in its order, then the hand-written ones. */
const TOOL_NAMES = [
  "retirement_verdict",
  "coast_fire",
  "retirement_withdrawal",
  "year_detail",
  "savings_rate",
  "paycheck",
  "emergency_fund",
  "net_worth_history",
  "project_retirement",
  "budget",
];
const coastFire = readingTool("coastFire");
/** The year year_detail is asked for: a working year in every seeded plan. */
const ASKED_YEAR = 2030;

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

/** A viewer's request context on a fresh database, and its seed handle. */
async function household() {
  const { db, rawDb, cleanup } = await createTestCaller(viewerSession);
  cleanups.push(cleanup);
  const ctx: Context = { db: rawDb, session: viewerSession, demoSchema: null };
  return { db, ctx };
}

/** A stub caller's settings query, answering `saved`. */
const savedSettings = (saved: { key: string; value: unknown }[] = []) => ({
  appSettings: { list: async () => saved },
});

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

/** Every tool's answer, by tool name, after one model turn calls them all. */
async function callAll(ctx: Context) {
  const outcomes = await chatTools.run(
    ctx,
    TOOL_NAMES.map((name) => ({
      name,
      input: name === "year_detail" ? { year: ASKED_YEAR } : {},
    })),
  );
  return Object.fromEntries(TOOL_NAMES.map((n, i) => [n, outcomes[i]]));
}

describe("the chat's tools", () => {
  it("are the data tools, merchant_spending, asset_mix and explain_ledgr, each a closed object", () => {
    expect(chatTools.definitions.map((d) => d.name)).toEqual([
      ...TOOL_NAMES,
      "merchant_spending",
      // Behind the portfolio permission, which this file's viewer lacks.
      "asset_mix",
      "explain_ledgr",
    ]);
    for (const d of chatTools.definitions)
      expect(d.input_schema).toMatchObject({
        type: "object",
        additionalProperties: false,
      });
  });

  it("answer a set-up household with summaries and years", async () => {
    const { db, ctx } = await household();
    const { personId, perfAcctId } = seedStandardDataset(db);
    db.insert(schema.retirementSettings)
      .values({
        personId,
        retirementAge: 62,
        endAge: 92,
        returnAfterRetirement: "0.045",
        annualInflation: "0.025",
        postRetirementInflation: "0.02",
      })
      .run();
    seedFirstProfileWithRaise(db, "0.03");
    db.insert(schema.returnRateTable)
      .values([
        { age: 30, rateOfReturn: "0.06" },
        { age: 62, rateOfReturn: "0.045" },
      ])
      .run();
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

    expect(answers.project_retirement).toMatchObject({
      content: {
        ready: true,
        run: expect.stringContaining("Not the Simulation"),
        withdrawalsStart: {
          year: { value: expect.any(Number) },
          ages: {
            value: [
              { person: { untrusted: "Test Person" }, age: expect.any(Number) },
            ],
          },
        },
        people: {
          rows: [
            {
              name: { untrusted: "Test Person" },
              retirementYear: expect.any(Number),
              written: {
                untrusted: expect.stringMatching(/^\d{4} \(Test Person \d+\)$/),
              },
              salaryRaise: 0.03,
            },
          ],
        },
        retirementBalanceAtStart: {
          value: { nominal: expect.any(Number), today: expect.any(Number) },
        },
        settings: {
          inflation: {
            value: 0.025,
            means: expect.stringMatching(/before and after retirement/),
          },
          spendingRaise: {
            value: 0.02,
            means: expect.stringContaining("Not an inflation rate"),
          },
          returnRateNow: { value: 0.06 },
          withdrawalStrategy: { value: "Fixed Real" },
        },
        warnings: expect.any(Array),
      },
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
      card: "Filing status",
    });
    expect(payFigure("federalAndFicaTax")?.means).toContain("state and local");
    expect(payFigure("federalEffectiveRate")?.means).toContain(
      "FICA is left out",
    );
    expect(text).not.toMatch(/"(totalTax|effectiveRate)":/);
    expect(answers.budget).toMatchObject({
      content: {
        ready: true,
        profile: { untrusted: "Main Budget" },
        activeColumn: { value: { untrusted: "Standard" } },
        columns: {
          rows: [
            {
              label: { untrusted: "Standard" },
              active: true,
              totalMonthly: 2800,
            },
          ],
        },
      },
    });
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
          stopNowPenaltyAvoidedShortfallRate: 0,
          stopNowMedianPenaltyAvoidedShortfallPV: 0,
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

  it("run the retirement tools on the Retirement page's input, its saved snapshot included", async () => {
    const asked: unknown[] = [];
    const ask = async (input: unknown) => {
      asked.push(input);
      return { result: null, notes: [] };
    };
    const caller = {
      settings: savedSettings([{ key: "retirement_snapshot_id", value: "7" }]),
      projection: { computeProjection: ask },
      // eslint-disable-next-line no-restricted-syntax -- a stub caller holds only the queries the tools call
    } as unknown as Parameters<typeof projectRetirement.run>[0];
    await projectRetirement.run(caller, {});
    // usePlanEngineInput's input: the page's cached runs are keyed by it.
    expect(asked).toEqual([
      {
        snapshotId: 7,
        decumulationDefaults: {
          withdrawalTaxPreference:
            defaultDecumulationConfig().withdrawalTaxPreference,
        },
      },
    ]);
  });

  it("send coast_fire's reading no input, so the server builds the saved plan's", async () => {
    const asked: unknown[] = [];
    const reading = coastFireReadingFor(undefined, undefined);
    await coastFire.run(readingCaller(reading, asked), {});
    expect(asked).toEqual([undefined]);
  });

  it("give the budget the Budget page's saved column, and mark it", async () => {
    const asked: unknown[] = [];
    const column = (totalMonthly: number) => ({
      totalMonthly,
      essentialTotal: 0,
      discretionaryTotal: totalMonthly,
      categories: [],
      warnings: [],
    });
    const caller = {
      settings: {
        appSettings: {
          list: async () => [{ key: "budget_active_column", value: 1 }],
        },
      },
      budget: {
        computeActiveSummary: async (input: unknown) => {
          asked.push(input);
          return {
            profile: { name: "Plan B", columnLabels: ["Lean", "Usual"] },
            result: column(3000),
            columnLabels: ["Lean", "Usual"],
            allColumnResults: [column(2000), column(3000)],
            columnMonths: null,
            weightedAnnualTotal: 36000,
            netMonthlyIncome: 5000,
          };
        },
      },
      // eslint-disable-next-line no-restricted-syntax -- a stub caller holds only the queries the tool calls
    } as unknown as Parameters<typeof budget.run>[0];
    const content = await budget.run(caller, {});
    expect(asked).toEqual([{ selectedColumn: 1 }]);
    expect(content).toMatchObject({
      activeColumn: { value: { untrusted: "Usual" } },
      annualTotal: { value: 36000 },
      columns: { rows: [{ active: false }, { active: true }] },
    });
    expect(unexplainedFigures(content)).toEqual([]);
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
    expect(held.figures.map((f) => f.key)).not.toContain(
      "coastFire.stopTodayShortfall",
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
    expect(answers.project_retirement).toMatchObject({
      content: { ready: false },
    });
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
    expect(answers.budget).toMatchObject({ content: { ready: false } });
    expect(answers.retirement_verdict).toMatchObject(notSetUp);
    expect(answers.year_detail).toMatchObject(notSetUp);
  });
});
