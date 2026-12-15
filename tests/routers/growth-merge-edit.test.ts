/**
 * What the move to one glide path per profile set aside, as the Retirement screen reads and acts
 * on it: use a set-aside mix for a profile, discard it, dismiss a note.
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
import { growthModelRouter } from "@/server/routers/growth-model";

const createTestCaller = createTestCallerFor({
  growthModel: growthModelRouter,
});

describe("set-aside glide paths and notes", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let stocks: number;
  let bonds: number;
  let profileId: number;
  const shares = (s: number) => ({ [stocks]: s, [bonds]: 1 - s });
  const customOf = (id: number) =>
    ctx.db
      .select()
      .from(sqlite.retirementProfileGlidePaths)
      .where(eq(sqlite.retirementProfileGlidePaths.profileId, id))
      .all();

  beforeAll(async () => {
    ctx = await createTestCaller(adminSession);
    const db = ctx.db;
    clearSimulationPresets(db);
    const assetClass = (name: string) =>
      db
        .insert(sqlite.assetClassParams)
        .values({ name, meanReturn: "0.05", stdDev: "0.1" })
        .returning()
        .get().id;
    stocks = assetClass("Merge Stocks");
    bonds = assetClass("Merge Bonds");
    for (const key of ["aggressive", "default", "conservative"])
      db.insert(sqlite.simulationPresets)
        .values({ key, label: key, description: key })
        .run();
    profileId = db
      .insert(sqlite.retirementProfiles)
      .values({ name: "Merge A" })
      .returning()
      .get().id;
    db.insert(sqlite.appSettings)
      .values({
        key: "growth_model_merge",
        value: {
          setAside: [
            {
              source: "benchmarks",
              readable: true,
              rows: [{ age: 30, allocations: shares(0.7) }],
            },
            {
              source: "custom",
              readable: true,
              rows: [{ age: 30, allocations: shares(0.2) }],
            },
            {
              source: "preset",
              readable: true,
              rows: null,
              preset: "aggressive",
            },
          ],
          notes: [{ kind: "centrePreset" }, { kind: "customNoMix" }],
        },
      })
      .run();
  });
  afterAll(() => ctx.cleanup());

  it("lists each set-aside mix and note", async () => {
    const view = await ctx.caller.growthModel.getSetAside();
    expect(view.setAside.map((e) => [e.index, e.source, e.canUse])).toEqual([
      [0, "benchmarks", true],
      [1, "custom", true],
      [2, "preset", true],
    ]);
    expect(view.notes.map((n) => n.kind)).toEqual([
      "centrePreset",
      "customNoMix",
    ]);
  });

  it("Use it makes the mix the profile's Custom glide path; the old Custom rows take its place", async () => {
    const before = await ctx.caller.growthModel.getSetAside();
    const used = await ctx.caller.growthModel.useSetAside({
      index: 0,
      retirementProfileId: profileId,
      expectedRevision: before.revision,
    });
    const profile = ctx.db
      .select()
      .from(sqlite.retirementProfiles)
      .where(eq(sqlite.retirementProfiles.id, profileId))
      .get();
    expect(profile?.glidePath).toBe("custom");
    expect(customOf(profileId).map((r) => Number(r.allocation))).toEqual(
      expect.arrayContaining([0.7, 0.3]),
    );
    // No Custom rows before, so the entry goes.
    expect(used.setAside.map((e) => e.source)).toEqual(["custom", "preset"]);
    const second = await ctx.caller.growthModel.useSetAside({
      index: 0,
      retirementProfileId: profileId,
      expectedRevision: used.revision,
    });
    expect(customOf(profileId).map((r) => Number(r.allocation))).toEqual(
      expect.arrayContaining([0.2, 0.8]),
    );
    expect(second.setAside[0]).toMatchObject({
      index: 0,
      source: "custom",
      rows: [
        {
          age: 30,
          allocations: [
            { assetClassId: stocks, share: 0.7 },
            { assetClassId: bonds, share: 0.3 },
          ],
        },
      ],
    });
    await expect(
      ctx.caller.growthModel.useSetAside({
        index: 0,
        retirementProfileId: profileId,
        expectedRevision: before.revision,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("a set-aside preset is picked, not copied", async () => {
    const view = await ctx.caller.growthModel.getSetAside();
    const preset = view.setAside.find((e) => e.source === "preset")!;
    await ctx.caller.growthModel.useSetAside({
      index: preset.index,
      retirementProfileId: profileId,
      expectedRevision: view.revision,
    });
    const profile = ctx.db
      .select()
      .from(sqlite.retirementProfiles)
      .where(eq(sqlite.retirementProfiles.id, profileId))
      .get();
    expect(profile?.glidePath).toBe("aggressive");
  });

  it("discards a mix and dismisses a note; a gone index is NOT_FOUND", async () => {
    const view = await ctx.caller.growthModel.getSetAside();
    const discarded = await ctx.caller.growthModel.discardSetAside({
      index: 0,
      expectedRevision: view.revision,
    });
    expect(discarded.setAside).toEqual([]);
    const dismissed = await ctx.caller.growthModel.dismissNote({
      index: 1,
      expectedRevision: discarded.revision,
    });
    expect(dismissed.notes.map((n) => n.kind)).toEqual(["centrePreset"]);
    await expect(
      ctx.caller.growthModel.discardSetAside({
        index: 5,
        expectedRevision: dismissed.revision,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    // A stale tab naming a place another write moved is refused, not acted on.
    await expect(
      ctx.caller.growthModel.dismissNote({
        index: 0,
        expectedRevision: discarded.revision,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("acting on the notes needs admin", async () => {
    const planner = await createTestCaller(
      createViewerSessionWithPermissions(["scenario"]),
    );
    try {
      await expect(
        planner.caller.growthModel.dismissNote({
          index: 0,
          expectedRevision: "any",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      planner.cleanup();
    }
  });
});
