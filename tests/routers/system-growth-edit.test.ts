/**
 * The household-wide parts of the growth model as Settings reads and edits them: the three
 * system glide paths and the fixed-rate table.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import {
  adminSession,
  createTestCallerFor,
  createViewerSessionWithPermissions,
} from "./setup";
import { clearSimulationPresets } from "../helpers/db-harness";
import * as sqlite from "@/lib/db/schema-sqlite";
import { ruleLine } from "@/lib/pure/simulation/growth-rule";
import {
  growthModelRouter,
  growthRatesRouter,
  systemGlidePathsRouter,
} from "@/server/routers/growth-model";

const createTestCaller = createTestCallerFor({
  growthModel: growthModelRouter,
  systemGlidePaths: systemGlidePathsRouter,
  growthRates: growthRatesRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const RULE = { startAge: 20, startRate: 0.1, endRate: 0.055 };

const mix = (age: number, stocks: number, s: number, b: number) => ({
  age,
  allocations: [
    { assetClassId: s, share: stocks },
    { assetClassId: b, share: Number((1 - stocks).toFixed(6)) },
  ],
});

describe("system glide paths and growth rates, on two classes of the household's own", () => {
  let ctx: Ctx;
  let stocks: number;
  let bonds: number;
  let onConservative: number;

  beforeAll(async () => {
    ctx = await createTestCaller(adminSession);
    const db = ctx.db;
    clearSimulationPresets(db);
    const assetClass = (name: string, meanReturn: string) =>
      db
        .insert(sqlite.assetClassParams)
        .values({ name, meanReturn, stdDev: "0.1" })
        .returning()
        .get().id;
    stocks = assetClass("System Stocks", "0.09");
    bonds = assetClass("System Bonds", "0.04");
    for (const key of ["aggressive", "default", "conservative"]) {
      const presetId = db
        .insert(sqlite.simulationPresets)
        .values({ key, label: key })
        .returning()
        .get().id;
      db.insert(sqlite.simulationPresetGlidePaths)
        .values([
          { presetId, age: 40, assetClassId: stocks, allocation: "0.6" },
          { presetId, age: 40, assetClassId: bonds, allocation: "0.4" },
        ])
        .run();
    }
    onConservative = db
      .insert(sqlite.retirementProfiles)
      .values({ name: "System A", glidePath: "conservative", growth: "mix" })
      .returning()
      .get().id;
    db.insert(sqlite.retirementProfiles).values({ name: "System B" }).run();
  });
  afterAll(() => ctx.cleanup());

  it("counts a Money Guy profile under Balanced, whose mix it runs on", async () => {
    const id = ctx.db
      .insert(sqlite.retirementProfiles)
      .values({ name: "System C", glidePath: "moneyGuy" })
      .returning()
      .get().id;
    const usedBy = async () =>
      (await ctx.caller.systemGlidePaths.list()).map((p) => [p.key, p.usedBy]);
    expect(await usedBy()).toEqual([
      ["aggressive", 0],
      ["default", 2],
      ["conservative", 1],
    ]);
    ctx.db
      .delete(sqlite.retirementProfiles)
      .where(eq(sqlite.retirementProfiles.id, id))
      .run();
  });

  it("lists the three in display order with the profiles on each; a save edits every profile on it", async () => {
    const list = await ctx.caller.systemGlidePaths.list();
    expect(list.map((p) => [p.key, p.usedBy])).toEqual([
      ["aggressive", 0],
      ["default", 1],
      ["conservative", 1],
    ]);
    const conservative = list[2]!;
    const saved = await ctx.caller.systemGlidePaths.save({
      key: "conservative",
      rows: [mix(40, 0.3, stocks, bonds)],
      expectedRevision: conservative.revision,
    });
    expect(saved.rows).toEqual([mix(40, 0.3, stocks, bonds)]);
    const onIt = await ctx.caller.growthModel.get({
      retirementProfileId: onConservative,
    });
    expect(onIt.rows).toEqual(saved.rows);
    await expect(
      ctx.caller.systemGlidePaths.save({
        key: "conservative",
        rows: [mix(40, 0.2, stocks, bonds)],
        expectedRevision: conservative.revision,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      ctx.caller.systemGlidePaths.save({
        key: "conservative",
        rows: [{ age: 40, allocations: [{ assetClassId: stocks, share: 1 }] }],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("refuses to go back to a published mix while a class it needs is gone", async () => {
    await expect(
      ctx.caller.systemGlidePaths.reset({ key: "default" }),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message:
        "Vanguard's mix uses US Equities, International Equities, US Bonds, International Bonds, TIPS, which no longer exists or is turned off.",
    });
  });

  it("the fixed rates start on the rule, a typed table collapses repeats, refuses a stale tab and Reset returns to the rule", async () => {
    const before = await ctx.caller.growthRates.get();
    expect(before.source).toBe("rule");
    expect(before.rule).toEqual({
      name: "Money Guy Wealth Multiplier",
      url: "https://moneyguy.com/tool/wealth-multiplier/",
      startAge: 20,
      startRate: "0.100000",
      endRate: "0.055000",
    });
    expect(before.line).toEqual(
      before.retirementAge === null
        ? []
        : ruleLine(RULE, before.retirementAge).map((b) => ({
            age: b.age,
            rate: b.rate.toFixed(6),
          })),
    );
    // Every profile's Fixed-return plan grows at it, whatever its stored growth column says.
    expect(before.usedBy).toBe(2);
    const saved = await ctx.caller.growthRates.save({
      rows: [
        { age: 40, rate: "0.070000" },
        { age: 0, rate: "0.07" },
        { age: 60, rate: "0.05" },
      ],
      expectedRevision: before.revision,
    });
    expect(saved.line).toEqual([
      { age: 0, rate: "0.070000" },
      { age: 60, rate: "0.050000" },
    ]);
    expect(saved.source).toBe("table");
    await expect(
      ctx.caller.growthRates.save({
        rows: [{ age: 0, rate: "0.06" }],
        expectedRevision: before.revision,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const reset = await ctx.caller.growthRates.reset({
      expectedRevision: saved.revision,
    });
    expect(reset.source).toBe("rule");
    expect(reset.line).toEqual(before.line);
    expect(ctx.db.select().from(sqlite.returnRateTable).all()).toHaveLength(0);
  });

  it("the switch that centres the Simulation on the table: off by default, saved on and off", async () => {
    expect((await ctx.caller.growthRates.get()).centreSimulation).toBe(false);
    const on = await ctx.caller.growthRates.setSimulationCentre({ on: true });
    expect(on.centreSimulation).toBe(true);
    const off = await ctx.caller.growthRates.setSimulationCentre({ on: false });
    expect(off.centreSimulation).toBe(false);
  });

  it("household-wide writes need admin", async () => {
    const planner = await createTestCaller(
      createViewerSessionWithPermissions(["scenario"]),
    );
    try {
      await expect(
        planner.caller.systemGlidePaths.reset({ key: "default" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(planner.caller.growthRates.reset({})).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        planner.caller.growthRates.setSimulationCentre({ on: true }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      planner.cleanup();
    }
  });
});

describe("the published mixes, on the shipped classes", () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await createTestCaller(adminSession);
  });
  afterAll(() => ctx.cleanup());

  it("each built-in names its source; with no plan it reads the age the documents assume", async () => {
    const list = await ctx.caller.systemGlidePaths.list();
    expect(
      list.map((p) => [
        p.published.shortName,
        p.published.source.publisher,
        p.published.source.date,
      ]),
    ).toEqual([
      ["Vanguard's mix", "Vanguard", "October 30, 2026"],
      ["Vanguard's mix", "Vanguard", "January 28, 2026"],
      ["Bogle's rule", "John C. Bogle", "January 2010"],
    ]);
    for (const p of list)
      expect(p).toMatchObject({
        isOwnVersion: false,
        mixIssue: "none",
        retirementAge: null,
      });
    const stocksAt = (path: (typeof list)[number], age: number) =>
      path.rows
        .find((r) => r.age === age)!
        .allocations.filter((a) =>
          ["US Equities", "International Equities"].includes(
            path.assetClasses.find((c) => c.id === a.assetClassId)!.name,
          ),
        )
        .reduce((sum, a) => sum + a.share, 0);
    expect(list.map((p) => stocksAt(p, 70))).toEqual([
      expect.closeTo(0.6 - (5 / 7) * 0.1, 9),
      expect.closeTo(0.5 - (5 / 7) * 0.2, 9),
      expect.closeTo(0.3, 9),
    ]);
  });

  it("saves the household's own version, stored as typed, and goes back to the published mix with no rows", async () => {
    const stored = () =>
      ctx.db.select().from(sqlite.simulationPresetGlidePaths).all();
    expect(stored()).toEqual([]);
    const [aggressive] = await ctx.caller.systemGlidePaths.list();
    // Every active class, the first at 100%.
    const active = aggressive!.assetClasses.filter((c) => c.isActive);
    const edited = await ctx.caller.systemGlidePaths.save({
      key: "aggressive",
      rows: [
        {
          age: 40,
          allocations: active.map((c, i) => ({
            assetClassId: c.id,
            share: i === 0 ? 1 : 0,
          })),
        },
      ],
    });
    expect(edited).toMatchObject({ isOwnVersion: true, limitedAges: null });
    expect(edited.rows).toHaveLength(1);
    expect(stored()).toHaveLength(active.length);
    const reset = await ctx.caller.systemGlidePaths.reset({
      key: "aggressive",
      expectedRevision: edited.revision,
    });
    expect(reset).toEqual(aggressive);
    expect(stored()).toEqual([]);
    // The published rows list every active class (one the mix leaves out at 0%), so a save of
    // them as read passes the same check, and stores the household's own version.
    for (const r of reset.rows)
      expect(r.allocations).toHaveLength(active.length);
    const again = await ctx.caller.systemGlidePaths.save({
      key: "aggressive",
      rows: reset.rows,
      expectedRevision: reset.revision,
    });
    expect(again.isOwnVersion).toBe(true);
  });
});
