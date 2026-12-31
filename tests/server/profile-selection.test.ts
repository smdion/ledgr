/**
 * resolveProfileSelection (DESIGN § Profiles and Plans: the rules): a budget or
 * savings request runs on each pay profile the page picked, else the
 * active one; null picks none.
 */
import "../routers/setup-mocks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activateProfile } from "../helpers/active-profile";
import { resolveProfileSelection } from "@/server/services/profile-selection";
import {
  createTestCallerFor,
  seedContributionProfile,
  seedSalaryProfile,
} from "../routers/setup";

// The test reads the database handles only, so it needs no routers.
const createTestCaller = createTestCallerFor({});

describe("resolveProfileSelection", () => {
  let harness: Awaited<ReturnType<typeof createTestCaller>>;
  let contribution: number;
  let salary: number;
  beforeAll(async () => {
    harness = await createTestCaller();
    const { db } = harness;
    contribution = seedContributionProfile(db, { name: "Active savings" });
    seedSalaryProfile(db, { name: "Not active" });
    salary = seedSalaryProfile(db, { name: "Active pay" });
    activateProfile(db, "contribution", contribution);
    activateProfile(db, "salary", salary);
    expect(salary).not.toBe(contribution);
  });
  afterAll(() => harness.cleanup());

  const scope = () => ({ db: harness.rawDb });

  it("takes the active profiles when nothing is picked", async () => {
    expect(await resolveProfileSelection(scope())).toEqual({
      contribProfileId: contribution,
      salaryProfileId: salary,
    });
  });

  it("takes each pick over the active one, and null as none", async () => {
    expect(await resolveProfileSelection(scope(), { contribution: 1 })).toEqual(
      { contribProfileId: 1, salaryProfileId: salary },
    );
    expect(
      await resolveProfileSelection(scope(), { contribution: null, salary: 1 }),
    ).toEqual({ contribProfileId: null, salaryProfileId: 1 });
  });
});
