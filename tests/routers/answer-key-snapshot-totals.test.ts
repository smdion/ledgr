/**
 * Answer key, HH-20: a snapshot's totals and each account's ending balance.
 *
 * The rules, and where they come from:
 * - Today's balances are the latest snapshot by its date (DESIGN § One
 *   source for each shared figure: "the latest snapshot"), not the one saved
 *   last.
 * - A snapshot's total is the sum of its rows, to the cent (RULES § Data
 *   and installs 1: money is summed in whole cents). The list and today's
 *   balances read one snapshot, so they state one total.
 * - An account held in parts is handled per part (owner rule), and its
 *   ending balance is the sum of its parts.
 * - The account's parent category decides, not a row's stored copy (DESIGN
 *   § Accounts, parts and owners).
 *
 * The household is invented. Every figure below is an entered amount, or a
 * sum of entered amounts worked by hand.
 */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import { getLatestSnapshot } from "@/server/data/snapshots";
import { computeSnapshotEndingBalances } from "@/lib/pure/accounts/portfolio";
import { netWorthRouter } from "@/server/routers/net-worth";
import { cents } from "../fixtures/answer-key";
import {
  adminSession,
  createTestCallerFor,
  seedPerformanceAccount,
  seedSnapshot,
} from "./setup";

const createTestCaller = createTestCallerFor({ netWorth: netWorthRouter });

/**
 * Two snapshots, the later date saved first. March 31: a 401(k) in two
 * parts (1,000.10 pre-tax and 2,500.25 Roth) and a Portfolio brokerage of
 * 499.65; 1,000.10 + 2,500.25 + 499.65 = 4,000.00. January 31: the 401(k)
 * alone at 0.10 + 0.20 = 0.30.
 */
async function seeded() {
  const t = await createTestCaller(adminSession);
  const k401 = seedPerformanceAccount(t.db, {
    accountLabel: "Invented 401(k)",
  });
  const brokerage = seedPerformanceAccount(t.db, {
    institution: "Northwind",
    accountType: "brokerage",
    accountLabel: "Invented brokerage",
    parentCategory: "Portfolio",
  });
  seedSnapshot(t.db, "2026-03-31", [
    { performanceAccountId: k401, amount: "1000.10", taxType: "preTax" },
    { performanceAccountId: k401, amount: "2500.25", taxType: "taxFree" },
    {
      performanceAccountId: brokerage,
      amount: "499.65",
      taxType: "afterTax",
      institution: "Northwind",
      accountType: "brokerage",
    },
  ]);
  seedSnapshot(t.db, "2026-01-31", [
    { performanceAccountId: k401, amount: "0.10", taxType: "preTax" },
    { performanceAccountId: k401, amount: "0.20", taxType: "taxFree" },
  ]);
  return { ...t, k401, brokerage };
}

describe("answer key: snapshot totals and ending balances (HH-20)", () => {
  it("networth/HH20-latest [HH-20] today's balances are March 31's, saved first: 4,000.00, the brokerage under Portfolio", async () => {
    const { rawDb, cleanup, brokerage } = await seeded();
    try {
      const latest = await getLatestSnapshot(rawDb);
      if (!latest) throw new Error("no latest snapshot");
      expect(latest.snapshot.snapshotDate).toBe("2026-03-31");
      cents(latest.total, 4_000);
      const parents = latest.accounts
        .filter((a) => a.performanceAccountId === brokerage)
        .map((a) => a.parentCategory);
      expect(parents).toEqual(["Portfolio"]);
    } finally {
      cleanup();
    }
  });

  it("networth/HH20-list [HH-20] the snapshot list states the same totals, to the cent: 4,000.00 and 0.30", async () => {
    const { caller, cleanup } = await seeded();
    try {
      const list = await caller.netWorth.listSnapshots({
        page: 1,
        pageSize: 50,
        sortCol: "date",
        sortDir: "desc",
      });
      expect(list.snapshots.map((s) => [s.snapshotDate, s.total])).toEqual([
        ["2026-03-31", 4_000],
        ["2026-01-31", 0.3],
      ]);
    } finally {
      cleanup();
    }
  });

  it("networth/HH20-ending [HH-20] each account's ending balance sums its parts: 401(k) 3,500.35, brokerage 499.65", async () => {
    const { rawDb, cleanup, k401, brokerage } = await seeded();
    try {
      const latest = await getLatestSnapshot(rawDb);
      if (!latest) throw new Error("no latest snapshot");
      const ending = computeSnapshotEndingBalances(
        latest.accounts.map((a) => ({
          performanceAccountId: a.performanceAccountId,
          amount: String(a.amount),
        })),
      );
      expect([...ending.keys()].sort()).toEqual([k401, brokerage].sort());
      cents(
        {
          k401: ending.get(k401) ?? NaN,
          brokerage: ending.get(brokerage) ?? NaN,
        },
        { k401: 3_500.35, brokerage: 499.65 },
      );
    } finally {
      cleanup();
    }
  });
});
