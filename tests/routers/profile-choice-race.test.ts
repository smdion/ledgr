/**
 * A profile is never deleted as another save picks it, nor picked as it is deleted: each
 * checks in the transaction that writes, so what the other save committed just before counts.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import {
  createTestCallerFor,
  seedBudgetProfile,
  seedContributionProfile,
  seedRetirementProfile,
  seedSalaryProfile,
} from "./setup";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { retirementRouter } from "@/server/routers/retirement";
import { settingsRouter } from "@/server/routers/settings";

const createTestCaller = createTestCallerFor({
  contributionProfile: contributionProfileRouter,
  retirement: retirementRouter,
  settings: settingsRouter,
});

describe("a profile picked and deleted at once", () => {
  let t: Awaited<ReturnType<typeof createTestCaller>>;
  let kept: number;
  let picked: number;

  beforeEach(async () => {
    t = await createTestCaller();
    kept = seedContributionProfile(t.db, { name: "Kept" });
    picked = seedContributionProfile(t.db, { name: "Picked" });
    makeActive(kept);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    t.cleanup();
  });

  const makeActive = (value: number) =>
    t.db
      .insert(schema.appSettings)
      .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value })
      .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
      .run();
  const deleteRow = (id: number) =>
    t.db
      .delete(schema.contributionProfiles)
      .where(eq(schema.contributionProfiles.id, id))
      .run();
  const profileIds = () =>
    t.db
      .select()
      .from(schema.contributionProfiles)
      .all()
      .map((p) => p.id);
  const activeId = () =>
    t.db
      .select()
      .from(schema.appSettings)
      .where(eq(schema.appSettings.key, SK_ACTIVE_CONTRIB_PROFILE_ID))
      .get()?.value;

  /** Runs `other` as the next save's transaction starts, as a save that committed just before. */
  const justBefore = (other: () => void) => {
    const begin = t.rawDb.transaction.bind(t.rawDb);
    vi.spyOn(t.rawDb, "transaction").mockImplementationOnce((...args) => {
      other();
      return begin(...args);
    });
  };

  it("a delete refuses a profile another save just made active", async () => {
    justBefore(() => makeActive(picked));
    await expect(
      t.caller.contributionProfile.delete({ id: picked }),
    ).rejects.toThrow(/active/i);
    expect(profileIds()).toContain(picked);
  });

  it("a profile another save just deleted isn't made active", async () => {
    justBefore(() => deleteRow(picked));
    await expect(
      t.caller.contributionProfile.setActive({ id: picked }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(activeId()).toBe(kept);
  });

  it("a Retirement budget isn't set to a Budget Profile another save just deleted", async () => {
    const budgetProfileId = await seedBudgetProfile(t.db);
    const id = await seedRetirementProfile(t.db);
    justBefore(() =>
      t.db
        .delete(schema.budgetProfiles)
        .where(eq(schema.budgetProfiles.id, budgetProfileId))
        .run(),
    );
    await expect(
      t.caller.retirement.retirementProfiles.update({
        id,
        retirementBudgetProfileId: budgetProfileId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("a Plan isn't saved with a profile another save just deleted", async () => {
    const plan = {
      name: "Lean",
      contributionProfileId: picked,
      salaryProfileId: seedSalaryProfile(t.db),
      budgetProfileId: await seedBudgetProfile(t.db),
      retirementProfileId: await seedRetirementProfile(t.db),
    };
    justBefore(() => deleteRow(picked));
    await expect(t.caller.settings.scenarios.create(plan)).rejects.toThrow(
      /doesn't exist/,
    );
    expect(await t.caller.settings.scenarios.list()).toEqual([]);
  });
});
