/** Adding an account row to a snapshot: only the latest snapshot, the
 *  master's parent category, and the year's Performance follows. */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import type { Permission } from "@/lib/config/permissions";
import {
  createTestCallerFor,
  createViewerSessionWithPermissions,
  seedPerformanceAccount,
  seedSnapshot,
} from "./setup";
import { netWorthRouter } from "@/server/routers/net-worth";
import { withCaller } from "../helpers/with-caller";

const createTestCaller = createTestCallerFor({
  netWorth: netWorthRouter,
});

const row = {
  institution: "Fidelity",
  taxType: "preTax" as const,
  amount: "5000",
  accountType: "401k" as const,
};

describe("portfolioSnapshots.create with a new account", () => {
  const withNew = {
    snapshotDate: "2025-07-01",
    accounts: [{ ...row, ownerPersonId: null, newAccount: true }],
  };

  it("needs the permission that adding an account needs", async () => {
    const as = (permissions: Permission[]) => () =>
      createTestCaller(createViewerSessionWithPermissions(permissions));
    await withCaller(as(["portfolio"]), async ({ caller, db }) => {
      const { create } = caller.netWorth.portfolioSnapshots;
      await expect(create(withNew)).rejects.toThrow(
        /performance permission required/,
      );
      // So does saying where an account's year starts.
      const [added] = withNew.accounts;
      const answered = { ...added!, newAccount: false, openedThatYear: false };
      await expect(
        create({ ...withNew, accounts: [answered] }),
      ).rejects.toThrow(/performance permission required/);
      expect(db.select().from(schema.performanceAccounts).all()).toEqual([]);
    });
    await withCaller(
      as(["portfolio", "performance"]),
      async ({ caller, db }) => {
        await caller.netWorth.portfolioSnapshots.create(withNew);
        expect(
          db.select().from(schema.performanceAccounts).all(),
        ).toMatchObject([
          { accountLabel: "Joint 401k (Fidelity)", ownershipType: "joint" },
        ]);
      },
    );
  });

  it("refuses one that names a closed account, and stores nothing", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedPerformanceAccount(db, { isActive: false });
      await expect(
        caller.netWorth.portfolioSnapshots.create(withNew),
      ).rejects.toThrow(/is closed\. Reopen it/);
      expect(db.select().from(schema.portfolioSnapshots).all()).toEqual([]);
    });
  });
});

describe("portfolioSnapshots.createAccount", () => {
  it("refuses an older snapshot", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const older = seedSnapshot(db, "2025-03-01", []);
      seedSnapshot(db, "2025-06-01", []);
      await expect(
        caller.netWorth.portfolioSnapshots.createAccount({
          ...row,
          snapshotId: older,
        }),
      ).rejects.toThrow(/most recent snapshot/);
    });
  });

  it("an unlinked brokerage row needs a category, and the next snapshot keeps it", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const snap = seedSnapshot(db, "2025-06-01", []);
      const brokerage = {
        ...row,
        taxType: "afterTax" as const,
        accountType: "brokerage" as const,
      };
      const add = (parentCategory?: "Retirement") =>
        caller.netWorth.portfolioSnapshots.createAccount({
          ...brokerage,
          snapshotId: snap,
          parentCategory,
        });
      await expect(add()).rejects.toThrow(/Choose a Category/);
      expect((await add("Retirement")).parentCategory).toBe("Retirement");
      const ira = await caller.netWorth.portfolioSnapshots.createAccount({
        ...row,
        snapshotId: snap,
      });
      expect(ira.parentCategory).toBe("Retirement");

      // The New snapshot form sends no category: a row already held keeps its
      // own, and a new one is refused.
      const save = (snapshotDate: string, institution: string) =>
        caller.netWorth.portfolioSnapshots.create({
          snapshotDate,
          accounts: [{ ...brokerage, institution, ownerPersonId: null }],
        });
      await expect(save("2025-07-01", "Elsewhere")).rejects.toThrow(
        /Choose a Category/,
      );
      const saved = await save("2025-07-01", "Fidelity");
      const [stored] = db
        .select()
        .from(schema.portfolioAccounts)
        .where(eq(schema.portfolioAccounts.snapshotId, saved.id))
        .all();
      expect(stored!.parentCategory).toBe("Retirement");
    });
  });

  it("a linked row takes the master's category and Performance follows", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const perfId = seedPerformanceAccount(db, {
        accountType: "brokerage",
        parentCategory: "Portfolio",
      });
      db.insert(schema.accountPerformance)
        .values({
          year: 2025,
          performanceAccountId: perfId,
          institution: "Fidelity",
          accountLabel: "401k",
          beginningBalance: "0",
          totalContributions: "0",
          yearlyGainLoss: "0",
          endingBalance: "0",
          employerContributions: "0",
          fees: "0",
          distributions: "0",
          isActive: true,
          parentCategory: "Portfolio",
        })
        .run();
      const snap = seedSnapshot(db, "2025-06-01", []);
      const created = await caller.netWorth.portfolioSnapshots.createAccount({
        ...row,
        accountType: "brokerage",
        taxType: "afterTax",
        snapshotId: snap,
        parentCategory: "Retirement",
        performanceAccountId: perfId,
      });
      expect(created.parentCategory).toBe("Portfolio");
      const [perf] = db
        .select()
        .from(schema.accountPerformance)
        .where(eq(schema.accountPerformance.performanceAccountId, perfId))
        .all();
      expect(Number(perf!.endingBalance)).toBe(5000);
    });
  });
});

describe("a Dec 31 snapshot saved after a January one", () => {
  it("takes its own year's closed parts and tax types, not January's", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const performanceAccountId = seedPerformanceAccount(db, {});
      const part = { performanceAccountId, amount: "100" };
      const typed = { ...row, performanceAccountId, ownerPersonId: null };
      // December holds an old row booked After-tax; January corrected it and closed the Roth part.
      seedSnapshot(db, "2025-12-15", [
        { ...part, taxType: "afterTax" },
        { ...part, taxType: "taxFree" },
      ]);
      const january = seedSnapshot(db, "2026-01-03", [
        { ...part, taxType: "preTax" },
        { ...part, taxType: "taxFree" },
      ]);
      const inJanuary = and(
        eq(schema.portfolioAccounts.snapshotId, january),
        eq(schema.portfolioAccounts.taxType, "taxFree"),
      );
      db.update(schema.portfolioAccounts)
        .set({ isActive: false })
        .where(inJanuary)
        .run();

      const saved = await caller.netWorth.portfolioSnapshots.create({
        snapshotDate: "2025-12-31",
        accounts: [
          { ...typed, taxType: "afterTax" },
          { ...typed, taxType: "taxFree" },
        ],
      });
      const rows = db
        .select()
        .from(schema.portfolioAccounts)
        .where(eq(schema.portfolioAccounts.snapshotId, saved.id))
        .all();
      expect(rows.map((r) => [r.taxType, r.isActive])).toEqual([
        ["afterTax", true],
        ["taxFree", true],
      ]);
    });
  });

  it("follows January for a part December doesn't hold, its mark and its stored tax type", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const performanceAccountId = seedPerformanceAccount(db, {});
      const part = { performanceAccountId, amount: "100" };
      const typed = { ...row, performanceAccountId, ownerPersonId: null };
      seedSnapshot(db, "2025-12-15", [{ ...part, taxType: "preTax" }]);
      const january = seedSnapshot(db, "2026-01-03", [
        { ...part, taxType: "afterTax" },
      ]);
      db.update(schema.portfolioAccounts)
        .set({ isActive: false })
        .where(eq(schema.portfolioAccounts.snapshotId, january))
        .run();
      const create = (taxType: "afterTax" | "hsa") =>
        caller.netWorth.portfolioSnapshots.create({
          snapshotDate: "2025-12-31",
          accounts: [
            { ...typed, taxType: "preTax" },
            { ...typed, taxType },
          ],
        });
      // Neither snapshot holds it, so it is new.
      await expect(create("hsa")).rejects.toThrow(/can't be saved as HSA/);
      const saved = await create("afterTax");
      const rows = db
        .select()
        .from(schema.portfolioAccounts)
        .where(eq(schema.portfolioAccounts.snapshotId, saved.id))
        .all();
      expect(rows.map((r) => [r.taxType, r.isActive])).toEqual([
        ["preTax", true],
        ["afterTax", false],
      ]);
    });
  });

  it("with none from its own year or before, follows the latest", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const performanceAccountId = seedPerformanceAccount(db, {});
      seedSnapshot(db, "2026-01-03", [{ performanceAccountId, amount: "100" }]);
      db.update(schema.portfolioAccounts).set({ isActive: false }).run();
      const saved = await caller.netWorth.portfolioSnapshots.create({
        snapshotDate: "2025-12-31",
        accounts: [{ ...row, performanceAccountId, ownerPersonId: null }],
      });
      const [stored] = db
        .select()
        .from(schema.portfolioAccounts)
        .where(eq(schema.portfolioAccounts.snapshotId, saved.id))
        .all();
      expect(stored!.isActive).toBe(false);
    });
  });
});

describe("a snapshot saved between two of its own year", () => {
  it("follows the one before it, not the year's last", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const performanceAccountId = seedPerformanceAccount(db, {});
      const part = { performanceAccountId, amount: "100" };
      // March holds an old row booked After-tax; September corrected it.
      seedSnapshot(db, "2025-03-31", [{ ...part, taxType: "afterTax" }]);
      seedSnapshot(db, "2025-09-30", [{ ...part, taxType: "preTax" }]);
      const saved = await caller.netWorth.portfolioSnapshots.create({
        snapshotDate: "2025-06-30",
        accounts: [
          {
            ...row,
            performanceAccountId,
            ownerPersonId: null,
            taxType: "afterTax",
          },
        ],
      });
      expect(saved.snapshotDate).toBe("2025-06-30");
    });
  });
});

describe("a tax type the row's account type doesn't hold", () => {
  it("createAccount refuses it, naming the tax types the account takes", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const snap = seedSnapshot(db, "2025-06-01", []);
      await expect(
        caller.netWorth.portfolioSnapshots.createAccount({
          ...row,
          taxType: "afterTax",
          snapshotId: snap,
        }),
      ).rejects.toThrow(
        /401k balances can't be saved as After-tax\. Choose Traditional or Roth\./,
      );
      await expect(
        caller.netWorth.portfolioSnapshots.createAccount({
          ...row,
          accountType: "hsa",
          taxType: "hsa",
          snapshotId: snap,
        }),
      ).resolves.toMatchObject({ taxType: "hsa" });
    });
  });

  it("a sub-type row is judged by its account's primary row", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const perfId = seedPerformanceAccount(db, {});
      const snap = seedSnapshot(db, "2025-06-01", [
        {
          performanceAccountId: perfId,
          amount: "100",
          accountType: "hsa",
          taxType: "hsa",
        },
      ]);
      await expect(
        caller.netWorth.portfolioSnapshots.createAccount({
          ...row,
          subType: "Rollover",
          performanceAccountId: perfId,
          snapshotId: snap,
        }),
      ).rejects.toThrow(
        /HSA balances can't be saved as Traditional\. Choose HSA\./,
      );
    });
  });

  it("updateAccount refuses changing a row to it, and the row keeps its own", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const perfId = seedPerformanceAccount(db, {});
      seedSnapshot(db, "2025-06-01", [
        { performanceAccountId: perfId, amount: "100" },
      ]);
      const [stored] = db.select().from(schema.portfolioAccounts).all();
      await expect(
        caller.netWorth.portfolioSnapshots.updateAccount({
          id: stored!.id,
          taxType: "hsa",
        }),
      ).rejects.toThrow(/can't be saved as HSA/);
      await caller.netWorth.portfolioSnapshots.updateAccount({
        id: stored!.id,
        taxType: "taxFree",
      });
      const [after] = db.select().from(schema.portfolioAccounts).all();
      expect(after!.taxType).toBe("taxFree");
    });
  });

  it("updateAccount saves a legacy row that already holds it when the edit re-sends it unchanged", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const perfId = seedPerformanceAccount(db, {});
      seedSnapshot(db, "2025-06-01", [
        { performanceAccountId: perfId, amount: "100", taxType: "afterTax" },
      ]);
      const [stored] = db.select().from(schema.portfolioAccounts).all();
      await expect(
        caller.netWorth.portfolioSnapshots.updateAccount({
          id: stored!.id,
          taxType: "afterTax",
          amount: "250",
        }),
      ).resolves.toMatchObject({ amountEdited: true });
      const [after] = db.select().from(schema.portfolioAccounts).all();
      expect(Number(after!.amount)).toBe(250);
      expect(after!.taxType).toBe("afterTax");
      await expect(
        caller.netWorth.portfolioSnapshots.updateAccount({
          id: stored!.id,
          taxType: "hsa",
        }),
      ).rejects.toThrow(/can't be saved as HSA/);
    });
  });

  const mistypedBrokerage = {
    ...row,
    accountType: "brokerage" as const,
    taxType: "preTax" as const,
    ownerPersonId: null,
    parentCategory: "Portfolio" as const,
  };

  it("a new snapshot refuses a row entered with it", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const create = caller.netWorth.portfolioSnapshots.create({
        snapshotDate: "2025-07-01",
        accounts: [
          { ...row, ownerPersonId: null, parentCategory: "Retirement" },
          mistypedBrokerage,
        ],
      });
      await expect(create).rejects.toThrow(
        /^Brokerage balances can't be saved as Traditional\. Choose After-tax\.$/,
      );
    });
  });

  it("a new snapshot keeps a row carried over unchanged from the latest one", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const previous = seedSnapshot(db, "2025-06-01", []);
      db.insert(schema.portfolioAccounts)
        .values({ ...mistypedBrokerage, snapshotId: previous })
        .run();
      await caller.netWorth.portfolioSnapshots.create({
        snapshotDate: "2025-07-01",
        accounts: [mistypedBrokerage],
      });
      const [snapshot] = db
        .select()
        .from(schema.portfolioSnapshots)
        .where(eq(schema.portfolioSnapshots.snapshotDate, "2025-07-01"))
        .all();
      const saved = db
        .select()
        .from(schema.portfolioAccounts)
        .where(eq(schema.portfolioAccounts.snapshotId, snapshot!.id))
        .all();
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({
        accountType: "brokerage",
        taxType: "preTax",
        institution: "Fidelity",
      });
      expect(Number(saved[0]!.amount)).toBe(5000);
    });
  });
});
