/** A type with its own category gives a new contribution account that one; a
 *  brokerage account has none, so a create must carry it or link to a tracked
 *  account. An edit that leaves it out keeps the stored one. */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";
import { contributionRouter } from "@/server/routers/contribution";
import { withCaller } from "../helpers/with-caller";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});

const brokerage = {
  accountType: "brokerage" as const,
  taxTreatment: "after_tax" as const,
  employerMatchType: "none" as const,
};

describe("contribution.accounts parent category", () => {
  it("refuses a new brokerage account with none, and adds nothing", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const personId = await seedPerson(db, "Pat", "1990-01-01");
      await expect(
        caller.contribution.accounts.create({ ...brokerage, personId }),
      ).rejects.toThrow(/Choose a Category/);
      expect(await caller.contribution.accounts.list()).toEqual([]);
    });
  });

  it("keeps the one chosen, through an edit that leaves it out", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const personId = await seedPerson(db, "Pat", "1990-01-01");
      const base = { ...brokerage, personId };
      const created = await caller.contribution.accounts.create({
        ...base,
        parentCategory: "Retirement",
      });
      expect(created!.parentCategory).toBe("Retirement");
      const updated = await caller.contribution.accounts.update({
        ...base,
        id: created!.id,
      });
      expect(updated!.parentCategory).toBe("Retirement");
    });
  });

  it("takes a linked tracked account's, or its type's own", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const personId = await seedPerson(db, "Pat", "1990-01-01");
      const performanceAccountId = seedPerformanceAccount(db, {
        accountType: "brokerage",
        parentCategory: "Portfolio",
      });
      const linked = await caller.contribution.accounts.create({
        ...brokerage,
        personId,
        performanceAccountId,
      });
      expect(linked!.parentCategory).toBe("Portfolio");
      const ira = await caller.contribution.accounts.create({
        personId,
        accountType: "ira",
        taxTreatment: "pre_tax",
        employerMatchType: "none",
      });
      expect(ira!.parentCategory).toBe("Retirement");
    });
  });
});
