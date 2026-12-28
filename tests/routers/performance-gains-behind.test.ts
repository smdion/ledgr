/**
 * The Performance summary's account rows: the days that explain a gain's
 * difference (`gainsBehind`), and a Return with nothing about timing under it.
 * Invented household and figures.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import {
  createTestCallerFor,
  seedAppSetting,
  seedPerformanceAccount,
  seedSnapshot,
} from "./setup";
import { performanceRouter } from "@/server/routers/performance";

const createTestCaller = createTestCallerFor({
  performance: performanceRouter,
});

let t: Awaited<ReturnType<typeof createTestCaller>>;
beforeEach(async () => {
  t = await createTestCaller();
});
afterEach(() => t.cleanup());

const account = (accountLabel: string) =>
  seedPerformanceAccount(t.db, {
    accountLabel,
    accountType: "brokerage",
    parentCategory: "Portfolio",
    ownerPersonId: null,
  });

type AccountRow = typeof schema.accountPerformance.$inferInsert;
const row = (
  performanceAccountId: number,
  year: number,
  [begin, contributions, gain]: [number, number, number],
  over: Partial<AccountRow> = {},
) =>
  t.db
    .insert(schema.accountPerformance)
    .values({
      year,
      performanceAccountId,
      institution: "Vanguard",
      accountLabel: `Account ${performanceAccountId}`,
      parentCategory: "Portfolio",
      beginningBalance: String(begin),
      totalContributions: String(contributions),
      yearlyGainLoss: String(gain),
      endingBalance: String(begin + contributions + gain),
      employerContributions: "0",
      distributions: "0",
      fees: "0",
      ...over,
    })
    .run();

const summary = () => t.caller.performance.computeSummary();

describe("performance.computeSummary's gains behind their balances", () => {
  const stamp = (at: string) =>
    seedAppSetting(t.db, "performance_last_updated", at);
  const behindOf = async (id: number) =>
    (await summary()).accountRows.find((r) => r.performanceAccountId === id)!
      .gainsBehind;
  /** An account whose figures give $50 more than its gain. */
  const unbalanced = (year: number, over: Partial<AccountRow> = {}) => {
    const id = account("Alice Brokerage");
    row(id, year, [1_000, 0, 200], { endingBalance: "1250", ...over });
    return id;
  };

  const snapshot = (day: string, performanceAccountId: number) =>
    seedSnapshot(t.db, day, [
      { performanceAccountId, amount: "1250", taxType: "afterTax" },
    ]);

  it("names both days when the snapshot is later than the last update", async () => {
    const id = unbalanced(2026);
    stamp("2026-01-31T18:00:00.000Z");
    snapshot("2026-02-20", id);
    expect(await behindOf(id)).toEqual({
      gainsOn: "2026-01-31",
      balancesOn: "2026-02-20",
    });
  });

  it("is absent for an account the later snapshot doesn't hold", async () => {
    const id = unbalanced(2026);
    stamp("2026-01-31T18:00:00.000Z");
    snapshot("2026-02-20", account("Bob Brokerage"));
    expect(await behindOf(id)).toBeNull();
  });

  it("with last year still open, last year's row reads its own snapshot, not this year's", async () => {
    const id = unbalanced(2025);
    t.db
      .insert(schema.annualPerformance)
      .values({
        year: 2025,
        category: "Brokerage",
        beginningBalance: "1000",
        totalContributions: "0",
        yearlyGainLoss: "200",
        endingBalance: "1250",
        lifetimeGains: "200",
        lifetimeContributions: "0",
        lifetimeMatch: "0",
        isCurrentYear: true,
      })
      .run();
    stamp("2025-12-20T18:00:00.000Z");
    snapshot("2026-01-10", id);
    expect(await behindOf(id)).toBeNull();
    snapshot("2025-12-31", id);
    expect(await behindOf(id)).toEqual({
      gainsOn: "2025-12-20",
      balancesOn: "2025-12-31",
    });
    // Closed, its account keeps its own note.
    t.db
      .update(schema.annualPerformance)
      .set({ isFinalized: true, isCurrentYear: false })
      .run();
    expect(await behindOf(id)).toBeNull();
  });

  it("is absent on the same day, with no snapshot, or never updated", async () => {
    const id = unbalanced(2026);
    stamp("2026-02-20T18:00:00.000Z");
    expect(await behindOf(id)).toBeNull();
    snapshot("2026-02-20", id);
    expect(await behindOf(id)).toBeNull();
    t.db.delete(schema.appSettings).run();
    expect(await behindOf(id)).toBeNull();
  });

  it("is absent for an accepted difference", async () => {
    const accepted = unbalanced(2026, {
      acceptedChecks: {
        unbalanced: { amount: 50, note: "on purpose", on: "2026-01-31" },
      },
    });
    stamp("2026-01-31T18:00:00.000Z");
    snapshot("2026-02-20", accepted);
    expect(await behindOf(accepted)).toBeNull();
  });
});

describe("performance.computeSummary's returns", () => {
  it("carry nothing about timing, even where linked transactions date late money", async () => {
    const id = account("Alice Brokerage");
    // $100,000 start, $100,000 in on October 1, $10,000 gain.
    row(id, 2025, [100_000, 100_000, 10_000]);
    const linked = t.db
      .insert(schema.simplefinAccounts)
      .values({
        externalAccountId: "feed-1",
        orgName: "Example Bank",
        accountName: "Feed 1",
        lastBalance: "1000",
        linkedPerformanceAccountId: id,
        isIncluded: true,
      })
      .returning()
      .get().id;
    t.db
      .insert(schema.investmentTransactions)
      .values({
        simplefinAccountId: linked,
        externalId: "tx-1",
        posted: "2025-10-01",
        amount: "100000",
        description: "DEPOSIT",
        pending: false,
      })
      .run();

    const s = await summary();
    const rows = [...s.accountRows, ...s.annualRows];
    expect(rows.length).toBeGreaterThan(1);
    for (const r of rows) {
      expect(r).not.toHaveProperty("timing");
      expect(r).not.toHaveProperty("dated");
    }
  });
});
