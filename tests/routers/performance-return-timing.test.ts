/**
 * The Performance summary's timing lines, from linked accounts' posted
 * transactions (docs/CALCULATIONS.md HH-79). Invented household and figures;
 * each expected figure is worked by hand beside it. The rules themselves:
 * tests/pure/investments/answer-key-return-timing.test.ts.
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
import { snapshotAccountKey } from "@/lib/pure/accounts/portfolio";

const createTestCaller = createTestCallerFor({
  performance: performanceRouter,
});

let t: Awaited<ReturnType<typeof createTestCaller>>;
beforeEach(async () => {
  t = await createTestCaller();
});
afterEach(() => t.cleanup());

const account = (accountLabel: string, ownerPersonId: number | null = null) =>
  seedPerformanceAccount(t.db, {
    accountLabel,
    accountType: "brokerage",
    parentCategory: "Portfolio",
    ownerPersonId,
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

let feedCount = 0;
const feed = (
  performanceAccountId: number,
  subKey: string | null = null,
  isIncluded = true,
) =>
  t.db
    .insert(schema.simplefinAccounts)
    .values({
      externalAccountId: `feed-${++feedCount}`,
      orgName: "Example Bank",
      accountName: `Feed ${feedCount}`,
      lastBalance: "1000",
      linkedPerformanceAccountId: performanceAccountId,
      linkedSubKey: subKey,
      isIncluded,
    })
    .returning()
    .get().id;

let txCount = 0;
const deposit = (simplefinAccountId: number, posted: string, amount: number) =>
  t.db
    .insert(schema.investmentTransactions)
    .values({
      simplefinAccountId,
      externalId: `tx-${++txCount}`,
      posted,
      amount: String(amount),
      description: "DEPOSIT",
      pending: false,
    })
    .run();

const summary = () => t.caller.performance.computeSummary();
type Summary = Awaited<ReturnType<typeof summary>>;
const accountTiming = (s: Summary, id: number) =>
  s.accountRows.find((r) => r.performanceAccountId === id)!.timing;
const categoryTiming = (s: Summary, category: string, year: number) =>
  s.annualRows.find((r) => r.category === category && r.year === year)!.timing;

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

describe("performance.computeSummary timing lines", () => {
  it("dates an account and its category by the posted transactions", async () => {
    const alice = account("Alice Brokerage");
    const bob = account("Bob Brokerage");
    row(alice, 2025, [100_000, 100_000, 10_000]);
    row(bob, 2025, [20_000, 0, 2_000]);
    deposit(feed(alice), "2025-10-01", 100_000);
    const s = await summary();

    // 10,000 / (100,000 + 100,000 × 91/365) = 8.004%; today's is 6.667%.
    expect(accountTiming(s, alice)).toEqual({
      kind: "matters",
      byDate: expect.closeTo(0.080044, 6),
      through: null,
    });
    expect(accountTiming(s, bob)).toBeNull();
    // 12,000 / (120,000 + 24,931.51) = 8.280%; today's is 7.059%.
    for (const category of ["Brokerage", "Portfolio"])
      expect(categoryTiming(s, category, 2025)).toEqual({
        kind: "matters",
        byDate: expect.closeTo(0.082798, 6),
        through: null,
      });
    // Today's return is as it was.
    expect(
      s.accountRows.find((r) => r.performanceAccountId === alice)!
        .annualReturnPct,
    ).toBeCloseTo(10_000 / 150_000, 10);
  });

  it("one undated account makes its category not known, never the dated one", async () => {
    const alice = account("Alice Brokerage");
    const bob = account("Bob Brokerage");
    row(alice, 2025, [100_000, 100_000, 10_000]);
    row(bob, 2025, [20_000, 20_000, 3_000]);
    deposit(feed(alice), "2025-10-01", 100_000);
    const s = await summary();
    expect(accountTiming(s, alice)?.kind).toBe("matters");
    expect(accountTiming(s, bob)).toMatchObject({
      kind: "unknown",
      lastDay: 0.15,
    });
    // 13,000 on 120,000 + 120,000: 7.222% today, 10.833% on December 31.
    expect(categoryTiming(s, "Brokerage", 2025)).toEqual({
      kind: "unknown",
      firstDay: expect.closeTo(13_000 / (120_000 + (120_000 * 364) / 365), 10),
      lastDay: expect.closeTo(0.108333, 6),
      through: null,
    });
  });

  it("with no linked accounts, says not known and gives the two ends", async () => {
    const id = account("Bob Brokerage");
    row(id, 2021, [40_000, 40_000, 6_000]);
    const s = await summary();
    expect(accountTiming(s, id)).toEqual({
      kind: "unknown",
      firstDay: expect.closeTo(0.075103, 6),
      lastDay: expect.closeTo(0.15, 10),
      through: null,
    });
  });

  it("runs the year in progress to the last Performance update", async () => {
    const id = account("Alice Brokerage");
    row(id, 2026, [100_000, 100_000, 9_000]);
    t.db
      .insert(schema.annualPerformance)
      .values({
        year: 2026,
        category: "Brokerage",
        beginningBalance: "100000",
        totalContributions: "100000",
        yearlyGainLoss: "9000",
        endingBalance: "209000",
        lifetimeGains: "9000",
        lifetimeContributions: "100000",
        lifetimeMatch: "0",
        isCurrentYear: true,
      })
      .run();
    const linked = feed(id);
    deposit(linked, "2026-06-01", 100_000);
    deposit(linked, "2026-07-02", 5_000);
    // No update stamped yet: the period has no end, so no line.
    expect(accountTiming(await summary(), id)).toBeNull();

    seedAppSetting(
      t.db,
      "performance_last_updated",
      "2026-06-30T18:00:00.000Z",
    );
    const s = await summary();
    // 9,000 / (100,000 + 100,000 × 29/181) = 7.757%.
    const line = {
      kind: "matters",
      byDate: expect.closeTo(0.077571, 6),
      through: "2026-06-30",
    };
    expect(accountTiming(s, id)).toEqual(line);
    expect(categoryTiming(s, "Brokerage", 2026)).toEqual(line);
  });

  it("runs this year to the last update before any year has a category row", async () => {
    const id = account("Alice Brokerage");
    row(id, 2026, [100_000, 100_000, 9_000]);
    deposit(feed(id), "2026-02-01", 100_000);
    seedAppSetting(
      t.db,
      "performance_last_updated",
      "2026-03-01T18:00:00.000Z",
    );
    const s = await summary();
    expect(s.currentYear).toBeNull();
    // March 1 is day 60, February 1 day 32: 9,000 / (100,000 + 100,000 × 28/60)
    // = 6.136%, 0.14 of a point over today's 6.0%, so no line.
    expect(accountTiming(s, id)).toBeNull();
    expect(
      s.accountRows.find((r) => r.performanceAccountId === id)!.dated,
    ).toEqual({
      shift: expect.closeTo(-3_333.33, 2),
      period: { year: 2026, end: "2026-03-01", soFar: true },
    });
  });

  it("dates a person's row only from that person's own feeds", async () => {
    const person = (name: string) =>
      t.db
        .insert(schema.people)
        .values({ name, dateOfBirth: "1990-01-01" })
        .returning()
        .get().id;
    const alice = person("Alice");
    const bob = person("Bob");
    const shared = account("Joint Brokerage");
    const sub = (ownerPersonId: number) => ({
      performanceAccountId: shared,
      amount: "10000",
      taxType: "afterTax" as const,
      accountType: "brokerage",
      ownerPersonId,
    });
    seedSnapshot(t.db, "2026-01-02", [sub(alice), sub(bob)]);
    const keyOf = (ownerPersonId: number) =>
      snapshotAccountKey({
        performanceAccountId: shared,
        taxType: "afterTax",
        subType: null,
        ownerPersonId,
      });
    row(shared, 2025, [10_000, 10_000, 2_000], { ownerPersonId: alice });
    row(shared, 2025, [10_000, 10_000, 2_000], { ownerPersonId: bob });
    deposit(feed(shared, keyOf(alice)), "2025-01-01", 10_000);

    const timingOf = (s: Summary, owner: number) =>
      s.accountRows.find((r) => r.ownerPersonId === owner)!.timing;
    const s = await summary();
    // Hers: 2,000 / (10,000 + 10,000 × 364/365) = 10.014%, not 13.333%.
    expect(timingOf(s, alice)).toEqual({
      kind: "matters",
      byDate: expect.closeTo(0.100137, 6),
      through: null,
    });
    expect(timingOf(s, bob)?.kind).toBe("unknown");

    // A feed linked to the whole account can't say whose money it was.
    deposit(feed(shared), "2025-01-01", 10_000);
    const both = await summary();
    expect(timingOf(both, alice)?.kind).toBe("unknown");
    expect(timingOf(both, bob)?.kind).toBe("unknown");
  });

  it("reads no dates from an account left out of the sync", async () => {
    const id = account("Alice Brokerage");
    row(id, 2025, [100_000, 100_000, 10_000]);
    deposit(feed(id, null, false), "2025-10-01", 100_000);
    expect(accountTiming(await summary(), id)?.kind).toBe("unknown");
  });

  it("a finalized category whose stored return isn't the formula's has no line", async () => {
    const id = account("Bob Brokerage");
    row(id, 2021, [40_000, 40_000, 6_000]);
    t.db
      .insert(schema.annualPerformance)
      .values({
        year: 2021,
        category: "Brokerage",
        beginningBalance: "40000",
        totalContributions: "40000",
        yearlyGainLoss: "6000",
        endingBalance: "86000",
        annualReturnPct: "0.12",
        lifetimeGains: "6000",
        lifetimeContributions: "40000",
        lifetimeMatch: "0",
        isFinalized: true,
      })
      .run();
    const s = await summary();
    expect(categoryTiming(s, "Brokerage", 2021)).toBeNull();
    expect(accountTiming(s, id)?.kind).toBe("unknown");
  });
});
