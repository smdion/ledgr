/**
 * A Retirement Profile's growth travels with it: a duplicate keeps the growth choice, made or
 * not, and its own copy of the Custom rows; a delete removes the profile's Custom rows.
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import * as s from "@/lib/db/schema-sqlite";
import { adminSession, createTestCallerFor, seedPerson } from "./setup";
import { retirementRouter } from "@/server/routers/retirement";
import { noGrowthChoice } from "../helpers/growth-seed";

const createTestCaller = createTestCallerFor({ retirement: retirementRouter });

describe("a Retirement Profile's glide path on duplicate and delete", () => {
  it("copies the growth choice and the Custom rows; delete removes them", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const alex = await seedPerson(db, "Alex", "1988-03-04");
      await caller.retirement.retirementSettings.upsert({
        personId: alex,
        retirementAge: 62,
        endAge: 95,
        returnAfterRetirement: "0.05",
        annualInflation: "0.025",
      });
      const source = db.select().from(s.retirementProfiles).all()[0]!.id;
      const stocks = db.select().from(s.assetClassParams).all()[0]!.id;
      db.update(s.retirementProfiles)
        .set({ growthChoice: "custom" })
        .where(eq(s.retirementProfiles.id, source))
        .run();
      db.insert(s.retirementProfileGlidePaths)
        .values({
          profileId: source,
          age: 40,
          assetClassId: stocks,
          allocation: "1",
        })
        .run();

      const copy = await caller.retirement.retirementProfiles.duplicate({
        sourceProfileId: source,
        name: "Copy",
      });
      const rowsOf = (profileId: number) =>
        db
          .select()
          .from(s.retirementProfileGlidePaths)
          .where(eq(s.retirementProfileGlidePaths.profileId, profileId))
          .all()
          .map((r) => [r.age, r.assetClassId, Number(r.allocation)]);
      expect(copy).toMatchObject({ growthChoice: "custom" });
      expect(rowsOf(copy.id)).toEqual([[40, stocks, 1]]);
      expect(rowsOf(source)).toEqual([[40, stocks, 1]]);

      noGrowthChoice(db);
      expect(
        await caller.retirement.retirementProfiles.duplicate({
          sourceProfileId: source,
          name: "Unanswered copy",
        }),
      ).toMatchObject({ growthChoice: null });

      await caller.retirement.retirementProfiles.delete({ id: copy.id });
      expect(rowsOf(copy.id)).toEqual([]);
      expect(rowsOf(source)).toEqual([[40, stocks, 1]]);
    } finally {
      cleanup();
    }
  });
});
