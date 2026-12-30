/**
 * The household-wide part of the growth model as Settings reads and edits it: the three system
 * glide paths.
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
import {
  growthModelRouter,
  systemGlidePathsRouter,
} from "@/server/routers/growth-model";

const createTestCaller = createTestCallerFor({
  growthModel: growthModelRouter,
  systemGlidePaths: systemGlidePathsRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const mix = (age: number, stocks: number, s: number, b: number) => ({
  age,
  allocations: [
    { assetClassId: s, share: stocks },
    { assetClassId: b, share: Number((1 - stocks).toFixed(6)) },
  ],
});

describe("system glide paths, on two classes of the household's own", () => {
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
      .values({ name: "System A", growthChoice: "conservative" })
      .returning()
      .get().id;
    db.insert(sqlite.retirementProfiles)
      .values([
        { name: "System B", growthChoice: "default" },
        // Its growth choice isn't made, so it runs on none of them.
        { name: "System unanswered", glidePath: "aggressive" },
      ])
      .run();
  });
  afterAll(() => ctx.cleanup());

  it("counts a Money Guy profile under Balanced, whose mix it runs on", async () => {
    const id = ctx.db
      .insert(sqlite.retirementProfiles)
      .values({ name: "System C", growthChoice: "moneyGuy" })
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

  it("household-wide writes need admin", async () => {
    const planner = await createTestCaller(
      createViewerSessionWithPermissions(["scenario"]),
    );
    try {
      await expect(
        planner.caller.systemGlidePaths.reset({ key: "default" }),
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
