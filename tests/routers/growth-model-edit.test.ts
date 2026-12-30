/**
 * A profile's growth model as its screen reads and edits it: the growth choice and the profile's
 * own Custom rows, and the profiles whose choice isn't made.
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
      db
        .insert(sqlite.retirementProfiles)
        .values({ name, growthChoice: "default" })
        .returning()
        .get().id;
    profileId = profile("Edit A");
    otherId = profile("Edit B");
  });
  afterAll(() => ctx.cleanup());

  it("get: Balanced, no Custom rows, the editor's columns", async () => {
    const m = await ctx.caller.growthModel.get({
      retirementProfileId: profileId,
    });
    expect(m).toMatchObject({
      growthChoice: "default",
      customRows: null,
      mixIssue: "none",
      rows: [mix(40, 0.6, stocks, bonds)],
    });
    expect(m.assetClasses.map((c) => c.id)).toEqual([stocks, bonds]);
    await expect(
      ctx.caller.growthModel.get({ retirementProfileId: 999999 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("a profile with no choice is listed with what it ran on, reads no mix and no rates, and leaves the list when it is answered", async () => {
    const { caller, db } = ctx;
    const upgraded = db
      .insert(sqlite.retirementProfiles)
      .values({ name: "Edit upgraded", glidePath: "conservative" })
      .returning()
      .get().id;
    const id = { retirementProfileId: upgraded };
    expect(await caller.growthModel.listUnanswered()).toEqual({
      profiles: [
        {
          id: upgraded,
          name: "Edit upgraded",
          simulation: "conservative",
          // Neither has rows saved, so the question opens their editor.
          needRows: ["custom", "typedRates"],
        },
      ],
      typedRates: false,
    });
    expect(await caller.growthModel.get(id)).toMatchObject({
      growthChoice: null,
      mixIssue: "no_choice",
      rows: [],
      // The Custom editor starts from Balanced's mix while there is nothing else to start from.
      customStart: [mix(40, 0.6, stocks, bonds)],
      rates: [],
      notes: [],
    });
    const answered = await caller.growthModel.setGrowthChoice({
      ...id,
      growthChoice: "default",
    });
    expect(answered).toMatchObject({
      growthChoice: "default",
      mixIssue: "none",
    });
    expect((await caller.growthModel.listUnanswered()).profiles).toEqual([]);
    db.insert(sqlite.returnRateTable)
      .values({ age: 0, rateOfReturn: "0.07" })
      .run();
    expect((await caller.growthModel.listUnanswered()).typedRates).toBe(true);
    db.delete(sqlite.returnRateTable).run();
  });

  it("the typed rates: refused with none typed; a save chooses them; a stale tab is refused", async () => {
    const { caller, db } = ctx;
    const id = { retirementProfileId: profileId };
    const choose = () =>
      caller.growthModel.setGrowthChoice({ ...id, growthChoice: "typedRates" });
    await expect(choose()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message:
        "No growth rates are typed yet. Type your rates by age on the profile first.",
    });
    const before = await caller.growthModel.get(id);
    expect(before.needRows).toContain("typedRates");
    expect(before.typedRates).toMatchObject({ rows: [], usedBy: 0 });
    const saved = await caller.growthModel.saveTypedRates({
      ...id,
      // Out of order, and 50 repeats the rate before it.
      rows: [
        { age: 65, rate: "0.05" },
        { age: 0, rate: "0.07" },
        { age: 50, rate: "0.070000" },
      ],
      expectedRevision: before.typedRates.revision,
    });
    const rows = [
      { age: 0, rate: "0.07" },
      { age: 65, rate: "0.05" },
    ];
    expect(saved).toMatchObject({
      growthChoice: "typedRates",
      returns: { unusedBecause: "typedRates" },
      typedRates: { rows, usedBy: 1 },
      // The swings are Balanced's.
      rows: [mix(40, 0.6, stocks, bonds)],
    });
    expect(saved.needRows).not.toContain("typedRates");
    await expect(
      caller.growthModel.saveTypedRates({
        ...id,
        rows: [{ age: 0, rate: "0.01" }],
        expectedRevision: before.typedRates.revision,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    // Another profile takes the same rates by choosing them, and leaving keeps them.
    const other = { retirementProfileId: otherId };
    expect(
      await caller.growthModel.setGrowthChoice({
        ...other,
        growthChoice: "typedRates",
      }),
    ).toMatchObject({ typedRates: { rows, usedBy: 2 } });
    for (const back of [id, other])
      await caller.growthModel.setGrowthChoice({
        ...back,
        growthChoice: "default",
      });
    expect((await caller.growthModel.get(id)).typedRates).toMatchObject({
      rows,
      usedBy: 0,
    });
    db.delete(sqlite.returnRateTable).run();
  });

  it("the typed rates are the whole household's, so saving them needs an admin", async () => {
    const planner = await createTestCaller(
      createViewerSessionWithPermissions(["scenario"]),
    );
    try {
      await expect(
        planner.caller.growthModel.saveTypedRates({
          retirementProfileId: profileId,
          rows: [{ age: 0, rate: "0.07" }],
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      planner.cleanup();
    }
  });

  it("Custom: refused with no rows; a save picks it; a stale tab or a missing class is refused", async () => {
    const id = { retirementProfileId: profileId };
    await expect(
      ctx.caller.growthModel.setGrowthChoice({ ...id, growthChoice: "custom" }),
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
      growthChoice: "custom",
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

  it("Custom keeps its rows when not chosen", async () => {
    const id = { retirementProfileId: profileId };
    const moved = await ctx.caller.growthModel.setGrowthChoice({
      ...id,
      growthChoice: "aggressive",
    });
    expect(moved.growthChoice).toBe("aggressive");
    expect(moved.customRows).not.toBeNull();
    const back = await ctx.caller.growthModel.setGrowthChoice({
      ...id,
      growthChoice: "custom",
    });
    expect(back.growthChoice).toBe("custom");
  });

  it("Money Guy is picked like a built-in and reads Balanced's mix, never the profile's Custom rows", async () => {
    const id = { retirementProfileId: profileId };
    const balanced = await ctx.caller.growthModel.setGrowthChoice({
      ...id,
      growthChoice: "default",
    });
    const picked = await ctx.caller.growthModel.setGrowthChoice({
      ...id,
      growthChoice: "moneyGuy",
    });
    expect(picked.growthChoice).toBe("moneyGuy");
    expect(picked.returns.unusedBecause).toBe("moneyGuy");
    expect(picked.notes).toEqual([]);
    expect(picked.rows).toEqual(balanced.rows);
    expect(picked.customRows).not.toEqual(picked.rows);
  });

  it("a stored choice this version doesn't know reads as no choice and says so", async () => {
    const newer = ctx.db
      .insert(sqlite.retirementProfiles)
      .values({ name: "Edit D", growthChoice: "a-newer-path" as "default" })
      .returning()
      .get().id;
    const m = await ctx.caller.growthModel.get({ retirementProfileId: newer });
    expect(m.growthChoice).toBeNull();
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
      ctx.caller.growthModel.setGrowthChoice({
        retirementProfileId: otherId,
        growthChoice: "aggressive",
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
        viewer.caller.growthModel.setGrowthChoice({
          retirementProfileId: otherId,
          growthChoice: "conservative",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      // Each caller opens its own database.
      const own = planner.db
        .insert(sqlite.retirementProfiles)
        .values({ name: "Edit C" })
        .returning()
        .get().id;
      await expect(
        planner.caller.growthModel.setGrowthChoice({
          retirementProfileId: own,
          growthChoice: "conservative",
        }),
      ).resolves.toMatchObject({ growthChoice: "conservative" });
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
