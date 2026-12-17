/**
 * `profilePlanAges` reads a profile's plan ages without the engine payload: it gives the
 * payload's own first day, current age and last year for every profile, and null where the
 * payload is null.
 */
import "../../../routers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import {
  createTestCallerFor,
  seedPerson,
  seedRetirementProfilePerson,
  seedSnapshot,
} from "../../../routers/setup";
import * as sqlite from "@/lib/db/schema-sqlite";
import type { Db } from "@/lib/db";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { profilePlanAges } from "@/server/services/profiles/plan-ages";

const createTestCaller = createTestCallerFor({});
const asOf = new Date(2026, 2, 10);

describe("profilePlanAges, on a couple with two profiles and a snapshot", () => {
  let appDb: Db;
  let cleanup: () => void;
  let first: number;
  let second: number;
  let empty: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    const db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const older = await seedPerson(db, "Avery", "1970-04-02");
    const primary = await seedPerson(db, "Blake", "1984-09-20");
    db.update(sqlite.people)
      .set({ isPrimaryUser: true })
      .where(eq(sqlite.people.id, primary))
      .run();
    const profile = (name: string) =>
      db.insert(sqlite.retirementProfiles).values({ name }).returning().get()
        .id;
    first = profile("Plan one");
    second = profile("Plan two");
    empty = profile("No settings");
    for (const [profileId, endAge] of [
      [first, 95],
      [second, 90],
    ] as const) {
      db.insert(sqlite.retirementSettings)
        .values({
          personId: primary,
          profileId,
          returnAfterRetirement: "0.04",
          annualInflation: "0.03",
          withdrawalRate: "0.04",
          filingStatus: "MFJ",
        })
        .run();
      await seedRetirementProfilePerson(db, profileId, primary, {
        retirementAge: 62,
        endAge,
        socialSecurityMonthly: "2000",
        ssStartAge: 67,
      });
    }
    await seedRetirementProfilePerson(db, second, older, { endAge: 104 });
    seedSnapshot(db, "2025-11-30");
  });
  afterAll(() => cleanup());

  it("gives the payload's first day, current age, retirement year and last year for each profile", async () => {
    const data = await fetchRetirementData(appDb, {});
    for (const id of [first, second]) {
      const payload = await buildEnginePayload(appDb, data, {
        asOf,
        retirementProfileId: id,
      });
      const { asOfDate, currentAge, projectionEndYear, retirementYear } =
        payload!.baseEngineInput;
      expect(await profilePlanAges(appDb, asOf, id)).toEqual({
        asOfDate,
        currentAge,
        projectionEndYear,
        retirementYear,
      });
    }
    expect((await profilePlanAges(appDb, asOf, second))?.asOfDate).toEqual(
      new Date(2025, 10, 30),
    );
    expect(
      (await profilePlanAges(appDb, asOf, second))?.projectionEndYear,
    ).toBe(1970 + 104);
  });

  it("is null for a profile with no settings row, as the payload", async () => {
    expect(await profilePlanAges(appDb, asOf, empty)).toBeNull();
  });
});
