/**
 * A Contribution or Salary Profile that a Changes by year row switches to isn't deleted: the
 * refusal names the years, and every row keeps its profile. A row is never saved with a
 * profile another save just deleted.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import {
  createTestCallerFor,
  seedContributionProfile,
  seedPerson,
  seedRetirementProfile,
  seedSalaryProfile,
} from "./setup";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { retirementRouter } from "@/server/routers/retirement";
import { salaryProfileRouter } from "@/server/routers/salary-profiles";

const createTestCaller = createTestCallerFor({
  contributionProfile: contributionProfileRouter,
  retirement: retirementRouter,
  salaryProfile: salaryProfileRouter,
});

describe("a profile a Changes by year row uses", () => {
  let t: Awaited<ReturnType<typeof createTestCaller>>;
  let alex: number;
  let sam: number;
  let base: number;

  beforeEach(async () => {
    t = await createTestCaller();
    base = await seedRetirementProfile(t.db, "Base");
    alex = await seedPerson(t.db, "Alex", "1988-03-04");
    sam = await seedPerson(t.db, "Sam", "1990-05-06");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    t.cleanup();
  });

  const change = (
    personId: number,
    projectionYear: number,
    profile: { contributionProfileId?: number; salaryProfileId?: number },
    profileId = base,
  ) =>
    t.caller.retirement.retirementSalaryOverrides.create({
      profileId,
      personId,
      projectionYear,
      overrideSalary: "90000",
      ...profile,
    });
  const rows = () => t.db.select().from(schema.retirementSalaryOverrides).all();

  describe.each([
    {
      name: "Contribution Profile",
      column: "contributionProfileId" as const,
      seed: (name: string) => seedContributionProfile(t.db, { name }),
      remove: (id: number) => t.caller.contributionProfile.delete({ id }),
    },
    {
      name: "Salary Profile",
      column: "salaryProfileId" as const,
      seed: (name: string) => seedSalaryProfile(t.db, { name }),
      remove: (id: number) => t.caller.salaryProfile.delete({ id }),
    },
  ])("$name", ({ column, seed, remove }) => {
    it("isn't deleted: each year and its person is named under its Retirement Profile, in order", async () => {
      const id = seed("Used");
      seed("Other");
      const early = await seedRetirementProfile(t.db, "Early");
      await change(sam, 2031, { [column]: id }, early);
      await change(alex, 2032, { [column]: id });
      await change(alex, 2030, { [column]: id });
      await change(sam, 2030, { [column]: id });
      await expect(remove(id)).rejects.toThrow(
        `Can't delete: Changes by year uses this profile in 2030 (Alex), 2030 (Sam), 2032 (Alex) of Retirement Profile "Base"; 2031 (Sam) of Retirement Profile "Early". An admin can delete those changes on the Retirement page first.`,
      );
      expect(rows().map((r) => r[column])).toEqual([id, id, id, id]);
    });

    it("is deleted once no year uses it, and other years are untouched", async () => {
      const id = seed("Used");
      const other = seed("Other");
      await change(alex, 2031, { [column]: other });
      const { id: row } = (await change(alex, 2030, { [column]: id }))!;
      await expect(remove(id)).rejects.toThrow(
        `in 2030 (Alex) of Retirement Profile "Base". An admin`,
      );
      await t.caller.retirement.retirementSalaryOverrides.delete({ id: row });
      await expect(remove(id)).resolves.toEqual({ ok: true });
      expect(rows().map((r) => r[column])).toEqual([other]);
    });
  });

  it("isn't saved on a year, new or edited, once another save deleted it", async () => {
    const id = seedContributionProfile(t.db, { name: "Gone soon" });
    const kept = seedContributionProfile(t.db, { name: "Kept" });
    const { id: row } = (await change(alex, 2030, {
      contributionProfileId: kept,
    }))!;
    const deletedJustBefore = () => {
      const begin = t.rawDb.transaction.bind(t.rawDb);
      vi.spyOn(t.rawDb, "transaction").mockImplementationOnce((...args) => {
        t.db
          .delete(schema.contributionProfiles)
          .where(eq(schema.contributionProfiles.id, id))
          .run();
        return begin(...args);
      });
    };
    deletedJustBefore();
    await expect(
      change(alex, 2031, { contributionProfileId: id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    deletedJustBefore();
    await expect(
      t.caller.retirement.retirementSalaryOverrides.update({
        id: row,
        personId: alex,
        projectionYear: 2030,
        overrideSalary: "95000",
        contributionProfileId: id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(rows().map((r) => r.contributionProfileId)).toEqual([kept]);
  });
});
