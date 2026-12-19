/**
 * With pay and no contribution accounts, year 0
 * contributes nothing, as a profile switch to such a profile does; the
 * fallback rate is for missing pay only. Year 0's rate is age step 0's.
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
        returnAfterRetirement: "0.04",
        annualInflation: "0.03",
        withdrawalRate: "0.04",
        filingStatus: "Single",
      })
      .run();
    seedFirstProfileWithRaise(ctx.db, null, {
      retirementAge: 65,
      endAge: 95,
      socialSecurityMonthly: "2000",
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
    const step = ageStepAt(payload.activeAgeSteps, year0);
    expect(step).toMatchObject({ year: year0, contributionRate: 0 });
    expect(step.retirementOnly).toBeDefined();
    // Step 0 is year 0 itself: never sent to the engine as a switch.
    expect((input.profileSwitches ?? []).map((s) => s.year)).not.toContain(
      year0,
    );
  });
});
