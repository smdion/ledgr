/**
 * A built-in glide path through its readers: it follows each profile's own retirement age, for one
 * person, a couple and someone already retired; the household's own version doesn't; and a class it
 * needs turned off says so. ("Retire 2 years later" is in projection-coverage.test.ts.)
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { seedJob, seedPerson, seedRetirementProfilePerson } from "./setup";
import { createTestCaller } from "./setup-app";
import * as schema from "@/lib/db/schema-sqlite";
import type { SystemGlidePathKey } from "@/lib/constants/glide-path";

type Db = BetterSQLite3Database<typeof schema>;

/** A profile on `glidePath`, each person with their own retirement age. */
async function seedPlan(
  db: Db,
  glidePath: SystemGlidePathKey,
  people: { born: number; retiresAt: number }[],
) {
  const ids: number[] = [];
  for (const [i, p] of people.entries())
    ids.push(await seedPerson(db, `Person ${i + 1}`, `${p.born}-06-01`));
  const profileId = db
    .insert(schema.retirementProfiles)
    .values({ name: `Plan ${glidePath}`, glidePath })
    .returning()
    .get().id;
  db.insert(schema.retirementSettings)
    .values({
      personId: ids[0]!,
      profileId,
      returnAfterRetirement: "0.04",
      annualInflation: "0.03",
    })
    .run();
  for (const [i, p] of people.entries())
    await seedRetirementProfilePerson(db, profileId, ids[i]!, {
      retirementAge: p.retiresAt,
      endAge: 95,
      ssStartAge: 67,
    });
  return profileId;
}

/** A mix's stock share at an age, from the rows a screen reads. */
function stocksAt(
  model: {
    rows: {
      age: number;
      allocations: { assetClassId: number; share: number }[];
    }[];
    assetClasses: { id: number; name: string }[];
  },
  age: number,
) {
  const stocks = model.assetClasses
    .filter((c) => c.name.endsWith("Equities"))
    .map((c) => c.id);
  const row = model.rows.find((r) => r.age === age)!;
  return row.allocations
    .filter((a) => stocks.includes(a.assetClassId))
    .reduce((sum, a) => sum + a.share, 0);
}

describe("a built-in glide path follows the plan's retirement age", () => {
  // Balanced is 50% at retirement and 30% from 7 years on.
  it.each([
    ["one person retiring at 55", [{ born: 1985, retiresAt: 55 }], 55],
    ["one person retiring at 65", [{ born: 1985, retiresAt: 65 }], 65],
    ["one person retired for years", [{ born: 1950, retiresAt: 60 }], 60],
  ])("%s", async (_, people, retiresAt) => {
    const { caller, db, cleanup } = await createTestCaller();
    try {
      const id = await seedPlan(db, "default", people);
      const model = await caller.growthModel.get({ retirementProfileId: id });
      expect(model.source?.product).toBe("Target Retirement Funds");
      expect(stocksAt(model, retiresAt)).toBeCloseTo(0.5, 9);
      expect(stocksAt(model, retiresAt + 7)).toBeCloseTo(0.3, 9);
    } finally {
      cleanup();
    }
  });

  it("a couple: the primary person's age in the year the last earner retires", async () => {
    const { caller, db, cleanup } = await createTestCaller();
    try {
      // Person 2 turns 62 in 2044, when Person 1, the primary, turns 64.
      const id = await seedPlan(db, "default", [
        { born: 1980, retiresAt: 60 },
        { born: 1982, retiresAt: 62 },
      ]);
      for (const { id: personId } of db.select().from(schema.people).all())
        seedJob(db, personId);
      const model = await caller.growthModel.get({ retirementProfileId: id });
      expect(stocksAt(model, 64)).toBeCloseTo(0.5, 9);
      const [, balanced] = await caller.systemGlidePaths.list();
      expect(balanced!.retirementAge).toBe(64);
    } finally {
      cleanup();
    }
  });

  it("Fewer stocks names the ages it holds Balanced's stocks, from today on; its own version has none", async () => {
    const { caller, db, cleanup } = await createTestCaller();
    try {
      const id = await seedPlan(db, "conservative", [
        { born: 1985, retiresAt: 55 },
      ]);
      const read = () => caller.growthModel.get({ retirementProfileId: id });
      const model = await read();
      expect(model.limitedAges).toEqual({ from: 58, to: 69 });
      expect(stocksAt(model, 60)).toBeCloseTo(0.5 - (5 / 7) * 0.2, 9);
      const [, , fewer] = await caller.systemGlidePaths.list();
      expect(fewer).toMatchObject({
        retirementAge: 55,
        limitedAges: { from: 58, to: 69 },
      });
      await caller.systemGlidePaths.save({
        key: "conservative",
        rows: fewer!.rows,
        expectedRevision: fewer!.revision,
      });
      expect(await read()).toMatchObject({ source: null, limitedAges: null });
    } finally {
      cleanup();
    }
  });

  it("a class the published mix needs turned off: no target, and the reason", async () => {
    const { caller, db, cleanup } = await createTestCaller();
    try {
      const id = await seedPlan(db, "default", [{ born: 1985, retiresAt: 65 }]);
      db.update(schema.assetClassParams)
        .set({ isActive: false })
        .where(eq(schema.assetClassParams.name, "International Bonds"))
        .run();
      const model = await caller.growthModel.get({ retirementProfileId: id });
      expect(model.mixIssue).toBe("gone_class");
      const overview = await caller.investments.getHoldingsOverview();
      expect(overview.targetGlidePath.mixIssue).toBe("gone_class");
      expect(overview.glidePath).toEqual([]);
    } finally {
      cleanup();
    }
  });

  it("Benchmarks draws Vanguard's line beside another mix, and not beside Balanced or Money Guy, whose mix is that line", async () => {
    const { caller, db, cleanup } = await createTestCaller();
    try {
      const id = await seedPlan(db, "aggressive", [
        { born: 1985, retiresAt: 60 },
      ]);
      const beside = await caller.investments.getHoldingsOverview();
      expect(beside.retirementAge).toBe(60);
      expect(beside.vanguardStocks![60]).toBeCloseTo(0.5, 9);
      expect(beside.vanguardStocks![35]).toBeCloseTo(0.9, 9);
      for (const glidePath of ["default", "moneyGuy"] as const) {
        await caller.growthModel.setGlidePath({
          retirementProfileId: id,
          glidePath,
        });
        const onThatLine = await caller.investments.getHoldingsOverview();
        expect(onThatLine.vanguardStocks, glidePath).toBeNull();
        expect(onThatLine.retirementAge).toBe(60);
      }
    } finally {
      cleanup();
    }
  });
});
