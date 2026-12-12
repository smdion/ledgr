/**
 * The chat's six tools (src/server/tools/): each runs its query as the
 * signed-in person and sends the model a summary with its units, years
 * rather than ages, and no year-by-year rows.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, afterEach } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import type { Context } from "@/server/trpc";
import { chatTools } from "@/server/tools";
import { budget } from "@/server/tools/household-tools";
import { coastFire } from "@/server/tools/coast-fire-tool";
import { projectRetirement } from "@/server/tools/retirement-tools";
import { retirementSimulation } from "@/server/tools/simulation-tool";
import { defaultDecumulationConfig } from "@/lib/config/account-types";
import { RETIRED_PLAN_FAILS } from "@/lib/config/display-labels";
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
import { unexplainedFigures } from "./figure-meanings";

const TOOL_NAMES = [
  "retirement_simulation",
  "project_retirement",
  "net_worth_history",
  "paycheck",
  "budget",
  "coast_fire",
];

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

/** A stub caller whose Coast FIRE reading answers `reading`, recording each input. */
function readingCaller(reading: CoastFireReading, asked: unknown[] = []) {
  const getCoastFire = async (input?: unknown) => {
    asked.push(input);
    return reading;
  };
  const caller = { projection: { readings: { getCoastFire } } };
  // eslint-disable-next-line no-restricted-syntax -- a stub caller holds only the one query the tool calls
  return caller as unknown as Parameters<typeof coastFire.run>[0];
}

/** Every tool's answer, by tool name, after one model turn calls them all. */
async function callAll(ctx: Context) {
  const outcomes = await chatTools.run(
    ctx,
    TOOL_NAMES.map((name) => ({ name, input: {} })),
  );
  return Object.fromEntries(TOOL_NAMES.map((n, i) => [n, outcomes[i]]));
}

describe("the chat's tools", () => {
  it("are the six data tools and explain_calculation, each a closed object", () => {
    expect(chatTools.definitions.map((d) => d.name)).toEqual([
      ...TOOL_NAMES,
      "explain_calculation",
    ]);
    for (const d of chatTools.definitions)
      expect(d.input_schema).toMatchObject({
        type: "object",
        additionalProperties: false,
      });
  });

  it("answer a set-up household with summaries, years and no ages", async () => {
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
    expect(text).not.toMatch(/"(age|averageAge|primaryBirthYear)":/);
    expect(text).not.toContain("projectionByYear");

    expect(answers.project_retirement).toMatchObject({
      content: {
        ready: true,
        run: expect.stringContaining("Not the Simulation"),
        withdrawalsStart: { value: expect.any(Number) },
        people: {
          rows: [
            {
              name: { untrusted: "Test Person" },
              retirementYear: expect.any(Number),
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
        ready: true,
        leads: "baseline",
        pageSays: { untrusted: expect.any(String) },
        simulation: { absent: "notRun" },
      },
    });
    // Unrecorded taxes stay absent, never $0; all accounts aren't "portfolio".
    expect(answers.net_worth_history).toMatchObject({
      content: {
        years: {
          rows: expect.arrayContaining([
            expect.objectContaining({
              isCurrentYear: true,
              taxesPaid: null,
              allAccounts: expect.any(Number),
            }),
          ]),
        },
      },
    });
    expect(text).not.toContain('"portfolio":');
    expect(answers.paycheck).toMatchObject({
      content: {
        people: {
          rows: [
            {
              name: { untrusted: "Test Person" },
              perCheck: expect.any(Object),
            },
          ],
        },
        household: {
          tax: {
            federalAndFicaTax: {
              means: expect.stringContaining("state and local"),
            },
            federalEffectiveRate: {
              means: expect.stringContaining("FICA is left out"),
            },
          },
        },
      },
    });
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
          },
          notes: [],
        },
        asOf: { year: 2026, age: 39 },
        person: "Alex",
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
    const content = await coastFire.run(readingCaller(reading), {});
    expect(content).toMatchObject({
      ready: true,
      pageSays: {
        untrusted:
          "Stopping today fails in the Simulation; contributions could stop in 2033 (Alex, 46)",
      },
      leads: "simulated",
      verdict: "stopTodayFails",
      when: {
        year: { value: 2033, label: "Contributions could stop in" },
        person: { untrusted: "Alex" },
        age: { value: 46 },
      },
      baseline: { answer: "today", sustainableWithdrawal: { value: 40000 } },
      simulation: {
        answer: { year: { value: 2033 } },
        stopNowSuccessRate: { value: 0.65 },
      },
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
    const content = await coastFire.run(readingCaller(reading), {});
    expect(content).toMatchObject({
      leads: "baseline",
      pageSays: { untrusted: expect.stringMatching(/^Baseline: .*2035/) },
      simulation: {
        absent: "notRun",
        says: expect.stringContaining("Run button"),
      },
    });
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
    const content = await coastFire.run(readingCaller(reading), {});
    expect(content).toMatchObject({
      pageSays: { untrusted: RETIRED_PLAN_FAILS },
      when: null,
      baseline: { answer: "retiredPlanFails" },
      simulation: { answer: "retiredPlanFails" },
    });
    // Nothing is left to stop, so no stop rate goes out either.
    expect(content).not.toHaveProperty("simulation.stopNowSuccessRate");
    const holds = { status: "already_coast" as const, age: 70, retired: true };
    const short = { rate: 0.3, shortfallToday: 12000 };
    const held = await coastFire.run(
      readingCaller({
        ...coastFireReadingFor(holds, holds),
        stopTodayGap: short,
      }),
      {},
    );
    expect(held).toMatchObject({
      when: null,
      baseline: { answer: "retiredPlanHolds" },
      simulation: { answer: "retiredPlanHolds" },
      stopTodayShortfall: null,
    });
  });

  it("send no Coast FIRE figures when no stop year is reachable", async () => {
    const never = { status: "unreachable" as const, age: null };
    const content = await coastFire.run(
      readingCaller(coastFireReadingFor(never, never)),
      {},
    );
    expect(content).toMatchObject({
      when: null,
      baseline: { answer: "unreachable" },
      simulation: { answer: "unreachable" },
    });
    expect(content).not.toHaveProperty("baseline.sustainableWithdrawal");
    expect(content).not.toHaveProperty("simulation.successRate");
  });

  it("answer an empty household as not set up, never failing", async () => {
    const { ctx } = await household();
    const answers = await callAll(ctx);
    for (const name of TOOL_NAMES)
      expect(answers[name], name).toMatchObject({ ok: true });
    expect(answers.project_retirement).toMatchObject({
      content: { ready: false },
    });
    expect(answers.coast_fire).toMatchObject({ content: { ready: false } });
    expect(answers.budget).toMatchObject({ content: { ready: false } });
    expect(answers.retirement_simulation).toMatchObject({
      content: {
        ready: false,
        answer: expect.stringContaining("Retirement page"),
      },
    });
  });

  it("give the last Simulation's success rate and Ledgr's verdict, read from the page's input", async () => {
    const asked: unknown[] = [];
    const summary = (successRate: number) => ({
      result: { successRate, todayBands: [] },
      computedAt: "2031-04-02T10:00:00.000Z",
    });
    const run = (successRate: number) =>
      retirementSimulation.run(
        {
          settings: savedSettings(),
          projection: {
            getSimulationSummary: async (input: unknown) => {
              asked.push(input);
              return summary(successRate);
            },
          },
          // eslint-disable-next-line no-restricted-syntax -- a stub caller holds only the queries the tool calls
        } as unknown as Parameters<typeof retirementSimulation.run>[0],
        {},
      );
    const passing = await run(0.93);
    expect(passing).toMatchObject({
      ready: true,
      successRate: { value: 0.93, label: "Portfolio Survival" },
      meetsBar: { value: true },
      bar: { value: 0.9 },
      ranAt: { value: "2031-04-02T10:00:00.000Z" },
    });
    expect(await run(0.89)).toMatchObject({ meetsBar: { value: false } });
    expect(unexplainedFigures(passing)).toEqual([]);
    // The dashboard's peek input, so the page's cached run is the one read.
    expect(asked[0]).toEqual({
      decumulationDefaults: {
        withdrawalTaxPreference:
          defaultDecumulationConfig().withdrawalTaxPreference,
      },
    });
  });
});
