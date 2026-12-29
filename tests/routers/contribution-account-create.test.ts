/** Adding a contribution account to a tracked account writes it and the
 *  inactive accounts for the other tax treatments, all or nothing. */
import "./setup-mocks";
import { describe, expect, it, vi } from "vitest";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";
import { contributionRouter } from "@/server/routers/contribution";

// Set: the type also "supports" no tax treatment at all, so writing the other
// accounts fails in the database (the column takes no null) after the first.
const breakStubs = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/config/account-types", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/config/account-types")>();
  return {
    ...actual,
    getAccountTypeConfig: (
      category: Parameters<typeof actual.getAccountTypeConfig>[0],
    ) => {
      const config = actual.getAccountTypeConfig(category);
      return breakStubs.on
        ? { ...config, supportedTaxTreatments: [null] }
        : config;
    },
  };
});

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});

describe("contribution.accounts.create on a tracked account", () => {
  it("a failed add leaves no account behind, so a retry adds one", async () => {
    const { caller, db, cleanup } = await createTestCaller();
    try {
      const input = {
        personId: await seedPerson(db, "Pat", "1990-01-01"),
        performanceAccountId: seedPerformanceAccount(db),
        accountType: "401k" as const,
        taxTreatment: "pre_tax" as const,
        employerMatchType: "none" as const,
      };
      breakStubs.on = true;
      await expect(
        caller.contribution.accounts.create(input),
      ).rejects.toThrow();
      expect(await caller.contribution.accounts.list()).toEqual([]);

      breakStubs.on = false;
      await caller.contribution.accounts.create(input);
      const rows = await caller.contribution.accounts.list();
      expect(rows.filter((r) => r.isActive)).toHaveLength(1);
      expect(rows.filter((r) => !r.isActive).length).toBeGreaterThan(0);
    } finally {
      breakStubs.on = false;
      cleanup();
    }
  });
});
