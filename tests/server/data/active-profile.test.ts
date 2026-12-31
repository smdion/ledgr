/** One active profile per kind: makeActive moves the mark, and the database refuses a second. */
import "../../routers/setup-mocks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import type { PlanProfileKind } from "@/lib/config/plans";
import { activeProfileId, makeActive } from "@/server/data/active-profile";
import {
  createTestCallerFor,
  seedBudgetProfile,
  seedContributionProfile,
  seedRetirementProfile,
  seedSalaryProfile,
} from "../../routers/setup";

const createTestCaller = createTestCallerFor({});
type Harness = Awaited<ReturnType<typeof createTestCaller>>;
type TestDb = Harness["db"];

const SEED: Record<
  PlanProfileKind,
  (db: TestDb, name: string) => number | Promise<number>
> = {
  budget: (db, name) => seedBudgetProfile(db, name),
  contribution: (db, name) => seedContributionProfile(db, { name }),
  salary: (db, name) => seedSalaryProfile(db, { name }),
  retirement: (db, name) => seedRetirementProfile(db, name),
};
const TABLE = {
  budget: schema.budgetProfiles,
  contribution: schema.contributionProfiles,
  salary: schema.salaryProfiles,
  retirement: schema.retirementProfiles,
} as const;

describe.each(["budget", "contribution", "salary", "retirement"] as const)(
  "the active %s profile",
  (kind) => {
    let h: Harness;
    let first: number;
    let second: number;
    beforeEach(async () => {
      h = await createTestCaller();
      first = await SEED[kind](h.db, "First");
      second = await SEED[kind](h.db, "Second");
      await makeActive(h.rawDb, kind, first);
    });
    afterEach(() => h.cleanup());

    it("moves to the one made active, and null leaves none", async () => {
      expect(await activeProfileId(h.rawDb, kind)).toBe(first);
      await makeActive(h.rawDb, kind, second);
      expect(await activeProfileId(h.rawDb, kind)).toBe(second);
      await makeActive(h.rawDb, kind, null);
      expect(await activeProfileId(h.rawDb, kind)).toBeNull();
    });

    it("stays when the one asked for is gone", async () => {
      await expect(makeActive(h.rawDb, kind, 9999)).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Profile not found",
      });
      expect(await activeProfileId(h.rawDb, kind)).toBe(first);
    });

    it("is one: the database refuses a second", () => {
      const table = TABLE[kind];
      expect(() =>
        h.db
          .update(table)
          .set({ isActive: true })
          .where(eq(table.id, second))
          .run(),
      ).toThrow();
    });
  },
);
