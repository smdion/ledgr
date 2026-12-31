/**
 * investments.computeYearReturnRanges: the Simulation's range of one year's
 * return for the comparison table, or the reason the Simulation can't give one.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { createTestCallerFor, seedProfilePlan } from "./setup";
import { investmentsRouter } from "@/server/routers/investments";

const createTestCaller = createTestCallerFor({
  investments: investmentsRouter,
});

describe("computeYearReturnRanges", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let personId: number;
  beforeAll(async () => {
    ctx = await createTestCaller();
    personId = ctx.db
      .insert(sqliteSchema.people)
      .values({
        name: "Alex Example",
        dateOfBirth: "1990-06-15",
        isPrimaryUser: true,
      })
      .returning()
      .get().id;
  });
  afterAll(() => ctx.cleanup());

  /** A Retirement Profile with a plan at `inflation`; returns its id. */
  async function profileWithPlan(inflation: string) {
    const profileId = ctx.db
      .insert(sqliteSchema.retirementProfiles)
      .values({ name: "Example Plan", growthChoice: "default", isActive: true })
      .returning()
      .get().id;
    await seedProfilePlan(ctx.db, profileId, personId, inflation);
    return profileId;
  }
  function removeProfiles() {
    ctx.db.delete(sqliteSchema.retirementProfilePeople).run();
    ctx.db.delete(sqliteSchema.retirementSettings).run();
    ctx.db.delete(sqliteSchema.retirementProfiles).run();
  }

  it("names a missing plan: the range needs the plan's inflation rate", async () => {
    const r = await ctx.caller.investments.computeYearReturnRanges({
      years: [2030],
    });
    expect(r.notConfigured).toBe("no_plan");
  });

  it("gives the ranges while the Simulation is configured, and the reason once it isn't", async () => {
    await profileWithPlan("0.03");
    const input = { years: [2030, 2040] };
    const before = await ctx.caller.investments.computeYearReturnRanges(input);
    expect(before.notConfigured).toBeNull();
    expect(before.presetLabel).toEqual(expect.any(String));
    expect(before.ranges).toHaveLength(2);

    ctx.db.update(sqliteSchema.assetClassParams).set({ isActive: false }).run();
    const after = await ctx.caller.investments.computeYearReturnRanges(input);
    expect(after).toEqual({
      presetLabel: null,
      presetKey: null,
      ranges: [],
      notConfigured: "no_asset_classes",
    });
    ctx.db.update(sqliteSchema.assetClassParams).set({ isActive: true }).run();
    removeProfiles();
  });

  it("reads the active Retirement Profile's growth choice, and its plan's inflation goes on top", async () => {
    await profileWithPlan("0.03");
    const read = () =>
      ctx.caller.investments.computeYearReturnRanges({ years: [2030] });
    const ownPick = await read();
    ctx.db
      .update(sqliteSchema.retirementSettings)
      .set({ annualInflation: "0.05" })
      .run();
    const dearer = await read();
    ctx.db
      .update(sqliteSchema.retirementProfiles)
      .set({ growthChoice: "conservative" })
      .run();
    const fewerStocks = await read();
    expect(dearer.ranges[0]!.high).toBeGreaterThan(ownPick.ranges[0]!.high);
    expect(fewerStocks.presetLabel).not.toBe(dearer.presetLabel);
    expect(fewerStocks.ranges[0]!.high).toBeLessThan(dearer.ranges[0]!.high);
    removeProfiles();
  });

  it("names a missing primary person", async () => {
    ctx.db.update(sqliteSchema.people).set({ isPrimaryUser: false }).run();
    const r = await ctx.caller.investments.computeYearReturnRanges({
      years: [2030],
    });
    expect(r.notConfigured).toBe("no_primary_person");
  });
});
