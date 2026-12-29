/**
 * Projection router coverage: computeStressTest, its Weak and Strong rows
 * and the plan row beside the nest egg reading.
 */
import "./setup-mocks";
import "./projection-coverage-mocks";
import { describe, it, expect } from "vitest";
import { seedJob } from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { noGrowthChoice } from "../helpers/growth-seed";
import { seedFullProjectionData } from "../helpers/projection-seed";
import { withCaller } from "../helpers/with-caller";
import {
  createTestCaller,
  setRetirementBudget,
  type Caller,
} from "./projection-coverage-helpers";

// ---------------------------------------------------------------------------
// computeStressTest
// ---------------------------------------------------------------------------

describe("projection router — computeStressTest", () => {
  it("returns empty scenarios when no retirement data is seeded", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const response = await caller.projection.computeStressTest();
      expect(response).toEqual({
        plan: null,
        scenarios: [],
        retirementAge: null,
      });
    });
  });

  it("no growth choice: asks for one, with no rows", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      noGrowthChoice(db);
      expect(await caller.projection.computeStressTest()).toEqual({
        plan: null,
        scenarios: [],
        retirementAge: null,
        notConfigured: "no_growth_choice",
      });
    });
  });

  /** The stress test's plan row, its stress rows and the nest egg reading, on the page's input. */
  async function planBesideReading(caller: Caller) {
    const page = { selection: {} };
    const stress = await caller.projection.computeStressTest(page);
    const reading = await caller.projection.readings.getNestEgg(page);
    const [weak, strong] = stress.scenarios;
    return { stress, weak, strong, atRetirement: reading.atRetirement };
  }

  it("a single person: the plan row is the nest egg reading's, at their retirement age", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const { stress, weak, strong, atRetirement } =
        await planBesideReading(caller);
      expect(stress.retirementAge).toBe(65);
      expect(atRetirement?.age).toBe(65);
      expect(stress.plan?.nestEggToday).toBe(
        Math.round(atRetirement!.baseline!.today * 100) / 100,
      );
      expect(weak!.nestEggToday).toBeLessThan(stress.plan!.nestEggToday!);
      expect(strong!.nestEggToday).toBeGreaterThan(stress.plan!.nestEggToday!);
    });
  });

  it("a couple whose partner retires later: the plan row sits between Weak and Strong, at the reading's age", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const partner = db
        .insert(schema.people)
        .values({ name: "Partner", dateOfBirth: "1990-06-15" })
        .returning({ id: schema.people.id })
        .get().id;
      seedJob(db, partner);
      // seedFullProjectionData made the first profile; both people raise 3% a year.
      const profileId = db.select().from(schema.retirementProfiles).get()!.id;
      db.update(schema.retirementProfilePeople)
        .set({ salaryAnnualIncrease: "0.03" })
        .run();
      db.insert(schema.retirementProfilePeople)
        .values({
          profileId,
          personId: partner,
          retirementAge: 70,
          endAge: 90,
          salaryAnnualIncrease: "0.03",
        })
        .run();
      const { stress, weak, strong, atRetirement } =
        await planBesideReading(caller);
      // Withdrawals start when the partner retires: the plan's age then is 70, not the
      // primary person's own 65, for the reading and every row alike.
      expect(stress.retirementAge).toBe(70);
      expect(atRetirement?.age).toBe(70);
      expect(stress.plan?.nestEggToday).toBe(
        Math.round(atRetirement!.baseline!.today * 100) / 100,
      );
      expect(weak!.nestEggToday).toBeLessThan(stress.plan!.nestEggToday!);
      expect(strong!.nestEggToday).toBeGreaterThan(stress.plan!.nestEggToday!);
    });
  });

  it("returns the two stress rows with seeded data", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);

      const response = await caller.projection.computeStressTest();
      expect(Array.isArray(response.scenarios)).toBe(true);
      expect(response.scenarios.map((s) => s.key)).toEqual(["weak", "strong"]);
      expect(response.retirementAge).toBeGreaterThan(0);

      for (const scenario of response.scenarios) {
        expect(scenario).toHaveProperty("label");
        expect(scenario).toHaveProperty("firstYearRate");
      }
    });
  });

  it("accepts optional overrides without throwing", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      setRetirementBudget(db, 4000);

      const response = await caller.projection.computeStressTest({
        selection: {
          accumulationBudget: { annualExpenses: 5000 },
        },
      });
      expect(Array.isArray(response.scenarios)).toBe(true);
    });
  });
});
