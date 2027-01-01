/**
 * With pay and no contribution accounts, year 0
 * contributes nothing, as a profile switch to such a profile does; the
 * fallback rate is for missing pay only. Year 0's rate is age step 0's.
 * And whether the plan says it starts with no saving.
 */
import "../../../../routers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  createTestCallerFor,
  seedPerson,
  seedJob,
  seedPerformanceAccount,
  seedSnapshot,
  seedFirstProfileWithRaise,
} from "../../../../routers/setup";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { ageStepAt } from "@/server/services/projection/engine-payload/age-steps";
import type { Db } from "@/lib/db";

const createTestCaller = createTestCallerFor({});

describe("buildEnginePayload — pay but no contribution accounts", () => {
  let appDb: Db;
  let cleanup: () => void;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const schema = await import("@/lib/db/schema");
    const personId = await seedPerson(ctx.db, "Alex", "1985-06-15");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
    (ctx.db as any)
      .insert(schema.retirementSettings)
      .values({
        personId,
        annualInflation: "0.03",
        filingStatus: "Single",
      })
      .run();
    seedFirstProfileWithRaise(ctx.db, null, {
      retirementAge: 65,
      endAge: 95,
      socialSecurityPia: "2000",
      ssStartAge: 67,
    });
    seedJob(ctx.db, personId, { annualSalary: "90000" });
    const perf = seedPerformanceAccount(ctx.db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personId,
    });
    seedSnapshot(ctx.db, "2025-06-15", [
      { performanceAccountId: perf, amount: "40000", taxType: "preTax" },
    ]);
  });

  afterAll(() => cleanup());

  it("year 0 and its age step both read a 0% retirement rate", async () => {
    const data = await fetchRetirementData(appDb, {});
    const payload = (await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    }))!;
    const input = payload.baseEngineInput;
    expect(input.contributionSpecs).toEqual([]);
    expect(input.accumulationDefaults.contributionRate).toBe(0);
    // A move in year 0 reads the same step, retirement slice included.
    const year0 = input.asOfDate.getFullYear();
    const step = ageStepAt(payload.accounts.activeAgeSteps, year0);
    expect(step).toMatchObject({ year: year0, contributionRate: 0 });
    expect(step.retirementOnly).toBeDefined();
    // Step 0 is year 0 itself: never sent to the engine as a switch.
    expect((input.profileSwitches ?? []).map((s) => s.year)).not.toContain(
      year0,
    );
  });

  // Alex, born 1985, on 2025-07-01: 40 is this year.
  it.each([
    ["works to 65", 65, null, true],
    ["leaves on October 31 this year", 40, "2025-10-31", true],
    ["retired this year", 40, null, false],
    ["retired before", 39, null, false],
  ])(
    "the no-saving note follows whether Alex still works: %s",
    async (_name, retirementAge, endDate, shown) => {
      const schema = await import("@/lib/db/schema");
      await appDb.update(schema.retirementProfilePeople).set({ retirementAge });
      await appDb.update(schema.jobs).set({ endDate });
      const data = await fetchRetirementData(appDb, {});
      const payload = (await buildEnginePayload(appDb, data, {
        asOf: new Date(2025, 6, 1),
      }))!;
      expect(payload.accounts.startsWithNoSaving).toBe(shown);
    },
  );

  // A percent of pay is $0 without pay: its amounts are set, and the profile's own note says what
  // is missing.
  it("no Salary Profile active: only that note, not one to set contribution amounts", async () => {
    const schema = await import("@/lib/db/schema");
    await appDb
      .update(schema.retirementProfilePeople)
      .set({ retirementAge: 65 });
    await appDb.update(schema.jobs).set({ endDate: null });
    await appDb.update(schema.salaryProfiles).set({ isActive: false });
    const data = await fetchRetirementData(appDb, {});
    const payload = (await buildEnginePayload(appDb, data, {
      asOf: new Date(2025, 6, 1),
    }))!;
    expect(payload.accounts.startsWithNoSaving).toBe(false);
    expect(payload.baseEngineInput.inputWarnings).toContain(
      "No Salary Profile is active, so no salaries are counted. Make one active on Profiles → Salary.",
    );
    await appDb.update(schema.salaryProfiles).set({ isActive: true });
  });
});
