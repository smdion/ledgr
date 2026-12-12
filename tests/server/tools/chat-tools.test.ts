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
import { coastFire, projectRetirement } from "@/server/tools/retirement-tools";
import { retirementSimulation } from "@/server/tools/simulation-tool";
import { defaultDecumulationConfig } from "@/lib/config/account-types";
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

/** Every tool's answer, by tool name, after one model turn calls them all. */
async function callAll(ctx: Context) {
  const outcomes = await chatTools.run(
    ctx,
    TOOL_NAMES.map((name) => ({ name, input: {} })),
  );
  return Object.fromEntries(TOOL_NAMES.map((n, i) => [n, outcomes[i]]));
}

describe("the chat's tools", () => {
  it("are the six, each taking an empty input the model can fill", () => {
    expect(chatTools.definitions.map((d) => d.name)).toEqual(TOOL_NAMES);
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
    expect(answers.coast_fire).toMatchObject({
      content: { ready: true, answer: expect.any(String) },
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

  it("give coast_fire's later stop as a calendar year, not an age", async () => {
    const found = {
      result: {
        status: "found",
        coastFireAge: 45,
        retired: false,
        sustainableWithdrawalToday: 40000,
        projectedExpensesAtRetirementToday: 38000,
        endRetirementBalanceToday: 250000,
      },
      notes: [],
      firstYear: { year: 2026, age: 36 },
    };
    const caller = {
      settings: savedSettings(),
      projection: { computeCoastFire: async () => found },
      // eslint-disable-next-line no-restricted-syntax -- a stub caller holds only the one query the tool calls
    } as unknown as Parameters<typeof coastFire.run>[0];
    const content = await coastFire.run(caller, {});
    expect(content).toMatchObject({
      answer: expect.stringContaining("later year"),
      stopInYear: { value: 2035, label: "Everyone stops contributing in" },
      sustainableWithdrawal: { value: 40000 },
    });
    expect(JSON.stringify(content)).not.toMatch(/Age|"age"/);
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
      projection: { computeProjection: ask, computeCoastFire: ask },
      // eslint-disable-next-line no-restricted-syntax -- a stub caller holds only the queries the tools call
    } as unknown as Parameters<typeof coastFire.run>[0];
    await projectRetirement.run(caller, {});
    await coastFire.run(caller, {});
    // usePlanEngineInput's input: the page's cached runs are keyed by it.
    const page = {
      snapshotId: 7,
      decumulationDefaults: {
        withdrawalTaxPreference:
          defaultDecumulationConfig().withdrawalTaxPreference,
      },
    };
    expect(asked).toEqual([page, page]);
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
      result: {
        status: "already_coast",
        coastFireAge: 70,
        retired: true,
        sustainableWithdrawalToday: 40000,
        projectedExpensesAtRetirementToday: 38000,
        endRetirementBalanceToday: 250000,
      },
      notes: [],
      firstYear: { year: 2026, age: 70 },
    };
    const caller = {
      settings: savedSettings(),
      projection: { computeCoastFire: async () => retired },
      // eslint-disable-next-line no-restricted-syntax -- a stub caller holds only the one query the tool calls
    } as unknown as Parameters<typeof coastFire.run>[0];
    const content = await coastFire.run(caller, {});
    expect(content).toMatchObject({
      answer: expect.stringContaining("Projection holds"),
    });
    expect(content).not.toHaveProperty("stopInYear");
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
