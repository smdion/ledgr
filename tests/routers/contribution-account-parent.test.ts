/** A type with its own category gives an account that one, whatever is sent; a
 *  brokerage account has none, so a create must carry it or link to a tracked
 *  account. An edit that leaves it out keeps the stored one. */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";
import { eq } from "drizzle-orm";
import { portfolioAccounts } from "@/lib/db/schema-sqlite";
import { contributionRouter } from "@/server/routers/contribution";
import { performanceRouter } from "@/server/routers/performance";
import { withCaller } from "../helpers/with-caller";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  performance: performanceRouter,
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

/** The four types whose money is always for retirement. */
const RETIREMENT_ONLY = [
  { accountType: "401k", taxTreatment: "pre_tax" },
  { accountType: "403b", taxTreatment: "pre_tax" },
  { accountType: "ira", taxTreatment: "tax_free" },
  { accountType: "hsa", taxTreatment: "hsa" },
] as const;

describe("only a brokerage account can be Portfolio money", () => {
  it.each(RETIREMENT_ONLY)(
    "a $accountType sent as Portfolio is saved as Retirement, new or edited",
    async (type) => {
      await withCaller(createTestCaller, async ({ caller, db }) => {
        const personId = await seedPerson(db, "Pat", "1990-01-01");
        const contribution = {
          ...type,
          personId,
          employerMatchType: "none" as const,
          parentCategory: "Portfolio" as const,
        };
        const created = await caller.contribution.accounts.create(contribution);
        expect(created!.parentCategory).toBe("Retirement");
        const edited = await caller.contribution.accounts.update({
          ...contribution,
          id: created!.id,
        });
        expect(edited!.parentCategory).toBe("Retirement");

        const account = {
          institution: "Example Bank",
          accountType: type.accountType,
          ownershipType: "individual" as const,
          ownerPersonId: personId,
          parentCategory: "Portfolio" as const,
        };
        const accounts = caller.performance.performanceAccounts;
        const tracked = await accounts.create(account);
        expect(tracked!.parentCategory).toBe("Retirement");
        const saved = await accounts.update({ ...account, id: tracked!.id });
        expect(saved!.parentCategory).toBe("Retirement");
      });
    },
  );

  it("a Portfolio brokerage changed to an IRA is Retirement money, its linked rows too", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const personId = await seedPerson(db, "Pat", "1990-01-01");
      const performanceAccountId = seedPerformanceAccount(db, {
        accountType: "brokerage",
        parentCategory: "Portfolio",
        ownerPersonId: personId,
      });
      await caller.contribution.accounts.create({
        ...brokerage,
        personId,
        performanceAccountId,
      });
      const snapshotId = seedSnapshot(db, "2026-01-31", [
        { performanceAccountId, amount: "1000", accountType: "brokerage" },
      ]);
      const account = {
        id: performanceAccountId,
        institution: "Example Bank",
        ownershipType: "individual" as const,
        ownerPersonId: personId,
        parentCategory: "Portfolio" as const,
      };
      const categories = async () => ({
        contributions: (await caller.contribution.accounts.list()).map(
          (c) => c.parentCategory,
        ),
        snapshot: db
          .select({ parent: portfolioAccounts.parentCategory })
          .from(portfolioAccounts)
          .where(eq(portfolioAccounts.snapshotId, snapshotId))
          .all()
          .map((row) => row.parent),
      });
      const accounts = caller.performance.performanceAccounts;
      await accounts.update({ ...account, accountType: "brokerage" });
      expect(await categories()).toEqual({
        contributions: ["Portfolio"],
        snapshot: ["Portfolio"],
      });
      const changed = await accounts.update({ ...account, accountType: "ira" });
      expect(changed!.parentCategory).toBe("Retirement");
      expect(await categories()).toEqual({
        contributions: ["Retirement"],
        snapshot: ["Retirement"],
      });
    });
  });

  it("an account's Portfolio choice doesn't reach a linked row of another type", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const personId = await seedPerson(db, "Pat", "1990-01-01");
      const performanceAccountId = seedPerformanceAccount(db, {
        accountType: "ira",
        ownerPersonId: personId,
      });
      await caller.contribution.accounts.create({
        personId,
        accountType: "ira",
        taxTreatment: "tax_free",
        employerMatchType: "none",
        performanceAccountId,
      });
      await caller.performance.performanceAccounts.update({
        id: performanceAccountId,
        institution: "Example Bank",
        accountType: "brokerage",
        ownershipType: "individual",
        ownerPersonId: personId,
        parentCategory: "Portfolio",
      });
      const rows = await caller.contribution.accounts.list();
      expect(new Set(rows.map((r) => r.parentCategory))).toEqual(
        new Set(["Retirement"]),
      );
    });
  });
});
