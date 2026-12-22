/**
 * A profile's growth model as the Retirement screen reads and edits it: the pick and the
 * profile's own Custom rows.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import {
  adminSession,
  createTestCallerFor,
  createViewerSessionWithPermissions,
  viewerSession,
} from "./setup";
import { clearSimulationPresets } from "../helpers/db-harness";
import * as sqlite from "@/lib/db/schema-sqlite";
import { growthModelRouter } from "@/server/routers/growth-model";

const createTestCaller = createTestCallerFor({
  growthModel: growthModelRouter,
});

const mix = (age: number, stocks: number, s: number, b: number) => ({
  age,
  allocations: [
    { assetClassId: s, share: stocks },
    { assetClassId: b, share: Number((1 - stocks).toFixed(6)) },
  ],
});

describe("a profile's growth model, on two classes of the household's own", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let stocks: number;
  let bonds: number;
  let profileId: number;
  let otherId: number;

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
    stocks = assetClass("Edit Stocks", "0.09");
    bonds = assetClass("Edit Bonds", "0.04");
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
    const profile = (name: string) =>
      db.insert(sqlite.retirementProfiles).values({ name }).returning().get()
        .id;
    profileId = profile("Edit A");
    otherId = profile("Edit B");
  });
  afterAll(() => ctx.cleanup());

  it("get: Moderate on the fixed rates, no Custom rows, the editor's columns", async () => {
    const m = await ctx.caller.growthModel.get({
      retirementProfileId: profileId,
    });
    expect(m).toMatchObject({
      glidePath: "default",
      customRows: null,
      mixIssue: "none",
      rows: [mix(40, 0.6, stocks, bonds)],
    });
    expect(m.assetClasses.map((c) => c.id)).toEqual([stocks, bonds]);
    expect(m).not.toHaveProperty("growth");
    await expect(
      ctx.caller.growthModel.get({ retirementProfileId: 999999 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("Custom: refused with no rows; a save picks it; a stale tab or a missing class is refused", async () => {
    const id = { retirementProfileId: profileId };
    await expect(
      ctx.caller.growthModel.setGlidePath({ ...id, glidePath: "custom" }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    const before = await ctx.caller.growthModel.get(id);
    expect(before.revision).toMatch(/^[0-9a-f]{64}$/);
    expect((await ctx.caller.growthModel.get(id)).revision).toBe(
      before.revision,
    );
    const rows = [mix(30, 0.9, stocks, bonds), mix(60, 0.5, stocks, bonds)];
    const saved = await ctx.caller.growthModel.saveCustomGlidePath({
      ...id,
      rows,
      expectedRevision: before.revision,
    });
    expect(saved).toMatchObject({
      glidePath: "custom",
      customRows: rows,
      rows,
    });
    await expect(
      ctx.caller.growthModel.saveCustomGlidePath({
        ...id,
        rows: [mix(30, 0.1, stocks, bonds)],
        expectedRevision: before.revision,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      ctx.caller.growthModel.saveCustomGlidePath({
        ...id,
        rows: [{ age: 30, allocations: [{ assetClassId: stocks, share: 1 }] }],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const kept = await ctx.caller.growthModel.get(id);
    expect(kept.customRows).toEqual(rows);
    expect(kept.revision).toBe(saved.revision);
    const other = await ctx.caller.growthModel.get({
      retirementProfileId: otherId,
    });
    expect(other.customRows).toBeNull();
  });

  it("Custom keeps its rows when not picked; there is no growth choice to write", async () => {
    const id = { retirementProfileId: profileId };
    const moved = await ctx.caller.growthModel.setGlidePath({
      ...id,
      glidePath: "aggressive",
    });
    expect(moved.glidePath).toBe("aggressive");
    expect(moved.customRows).not.toBeNull();
    const back = await ctx.caller.growthModel.setGlidePath({
      ...id,
      glidePath: "custom",
    });
    expect(back.glidePath).toBe("custom");
    expect(back).not.toHaveProperty("growth");
    expect("setGrowth" in ctx.caller.growthModel).toBe(false);
  });

  it("Money Guy is picked like a built-in and reads Balanced's mix, never the profile's Custom rows", async () => {
    const id = { retirementProfileId: profileId };
    const balanced = await ctx.caller.growthModel.setGlidePath({
      ...id,
      glidePath: "default",
    });
    const picked = await ctx.caller.growthModel.setGlidePath({
      ...id,
      glidePath: "moneyGuy",
    });
    expect(picked.glidePath).toBe("moneyGuy");
    expect(picked.returns.unusedBecause).toBe("ownRates");
    expect(picked.notes).toEqual([]);
    expect(picked.rows).toEqual(balanced.rows);
    expect(picked.customRows).not.toEqual(picked.rows);
  });

  it("a stored pick this version doesn't know reads as Moderate and says so", async () => {
    const newer = ctx.db
      .insert(sqlite.retirementProfiles)
      .values({ name: "Edit D", glidePath: "a-newer-path" as "default" })
      .returning()
      .get().id;
    const m = await ctx.caller.growthModel.get({ retirementProfileId: newer });
    expect(m.glidePath).toBe("default");
    expect(m.notes).toEqual([
      expect.stringContaining('"a-newer-path" is not one this version knows'),
    ]);
  });

  it("a system glide path whose row is gone can't be picked", async () => {
    ctx.db
      .delete(sqlite.simulationPresets)
      .where(eq(sqlite.simulationPresets.key, "aggressive"))
      .run();
    await expect(
      ctx.caller.growthModel.setGlidePath({
        retirementProfileId: otherId,
        glidePath: "aggressive",
      }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("a profile write needs the scenario permission", async () => {
    const viewer = await createTestCaller(viewerSession);
    const planner = await createTestCaller(
      createViewerSessionWithPermissions(["scenario"]),
    );
    try {
      await expect(
        viewer.caller.growthModel.setGlidePath({
          retirementProfileId: otherId,
          glidePath: "conservative",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      // Each caller opens its own database.
      const own = planner.db
        .insert(sqlite.retirementProfiles)
        .values({ name: "Edit C" })
        .returning()
        .get().id;
      await expect(
        planner.caller.growthModel.setGlidePath({
          retirementProfileId: own,
          glidePath: "conservative",
        }),
      ).resolves.toMatchObject({ glidePath: "conservative" });
      await expect(
        viewer.caller.growthModel.setReturnSource({
          retirementProfileId: otherId,
          returnSource: "forecast",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        planner.caller.growthModel.setReturnSource({
          retirementProfileId: own,
          returnSource: "forecast",
        }),
      ).resolves.toMatchObject({
        returns: { source: "forecast", unusedBecause: null },
      });
    } finally {
      viewer.cleanup();
      planner.cleanup();
    }
  });
});
