/**
 * Suggested Performance and Roth-basis figures from SimpleFIN transactions.
 * Invented household: Alice and Bob share an IRA tracked per person
 * (Alice's traditional + Roth, Bob's Roth), and Alice has a brokerage her
 * paycheck setup funds with an employer contribution.
 */
import "./setup-mocks";
import type { PortfolioTaxType } from "@/lib/config/enum-values";
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  vi,
} from "vitest";
import { eq } from "drizzle-orm";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedSnapshot,
} from "./setup";
import { snapshotAccountKey } from "@/lib/pure/accounts/portfolio";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import { investmentsRouter } from "@/server/routers/investments";
import { performanceRouter } from "@/server/routers/performance";
import { simplefinRouter } from "@/server/routers/simplefin";
import { taxBucketsRouter } from "@/server/routers/tax-buckets";
import { readsOf } from "@/server/data/request-scope";

const createTestCaller = createTestCallerFor({
  investments: investmentsRouter,
  performance: performanceRouter,
  simplefin: simplefinRouter,
  taxBuckets: taxBucketsRouter,
});

describe("investment suggestions", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  const ap: Record<string, number> = {};
  const basis: Record<string, number> = {};
  let alice: number;
  let bob: number;
  let addTx: (
    account: number,
    externalId: string,
    posted: string,
    amount: string,
    description: string,
  ) => number;
  let feeds: Record<string, number>;

  beforeAll(async () => {
    ctx = await createTestCaller();
    const db = ctx.db;
    const person = (name: string) =>
      db
        .insert(sqliteSchema.people)
        .values({ name, dateOfBirth: "1990-01-01" })
        .returning()
        .get().id;
    alice = person("Alice");
    bob = person("Bob");
    const ira = seedPerformanceAccount(db, {
      institution: "Example Bank",
      accountType: "ira",
      ownershipType: "joint",
      accountLabel: "IRA",
    });
    const brokerage = seedPerformanceAccount(db, {
      institution: "Example Bank",
      accountType: "brokerage",
      accountLabel: "Brokerage",
      ownerPersonId: null,
      parentCategory: "Portfolio",
    });
    const sub = (taxType: PortfolioTaxType, owner: number) => ({
      performanceAccountId: ira,
      amount: "10000",
      taxType,
      institution: "Example Bank",
      accountType: "ira",
      ownerPersonId: owner,
    });
    seedSnapshot(db, "2026-03-01", [
      sub("preTax", alice),
      sub("taxFree", alice),
      sub("taxFree", bob),
      {
        performanceAccountId: brokerage,
        amount: "5000",
        taxType: "afterTax",
        institution: "Example Bank",
        accountType: "brokerage",
      },
    ]);
    const key = (taxType: "preTax" | "taxFree", owner: number) =>
      snapshotAccountKey({
        performanceAccountId: ira,
        taxType,
        subType: null,
        ownerPersonId: owner,
      });
    const sf = (
      externalAccountId: string,
      linked: number,
      subKey: string | null,
      balance: string,
    ) =>
      db
        .insert(sqliteSchema.simplefinAccounts)
        .values({
          externalAccountId,
          orgName: "Example Bank",
          accountName: externalAccountId,
          lastBalance: balance,
          linkedPerformanceAccountId: linked,
          linkedSubKey: subKey,
        })
        .returning()
        .get().id;
    const aTrad = sf("a-trad", ira, key("preTax", alice), "9000");
    const aRoth = sf("a-roth", ira, key("taxFree", alice), "11500");
    const bRoth = sf("b-roth", ira, key("taxFree", bob), "10300");
    const brk = sf("brk", brokerage, null, "6100");

    const tx = (
      account: number,
      externalId: string,
      posted: string,
      amount: string,
      description: string,
    ) =>
      db
        .insert(sqliteSchema.investmentTransactions)
        .values({
          simplefinAccountId: account,
          externalId,
          posted,
          amount,
          description,
          pending: false,
        })
        .returning()
        .get().id;
    addTx = tx;
    feeds = { aTrad, aRoth, bRoth, brk };
    tx(aTrad, "t0", "2026-02-20", "999", "DEPOSIT"); // before the stamp
    tx(aTrad, "t1", "2026-03-10", "500", "DEPOSIT");
    tx(aTrad, "t2", "2026-03-12", "-500", "TRANSFER OUT");
    tx(aRoth, "t3", "2026-03-13", "500", "TRANSFER IN");
    tx(bRoth, "t4", "2026-03-15", "300", "DEPOSIT");
    tx(brk, "t5", "2026-03-20", "1000", "DEPOSIT");
    tx(brk, "t6", "2027-01-04", "800", "DEPOSIT"); // next year

    const row = (
      performanceAccountId: number,
      owner: number | null,
      label: string,
    ) =>
      db
        .insert(sqliteSchema.accountPerformance)
        .values({
          year: 2026,
          institution: "Example Bank",
          accountLabel: label,
          ownerPersonId: owner,
          beginningBalance: "10000",
          totalContributions: "1000",
          employerContributions: "200",
          figuresThrough: "2026-03-01",
          yearlyGainLoss: "0",
          endingBalance: "11000",
          parentCategory: "Retirement",
          performanceAccountId,
        })
        .returning()
        .get().id;
    ap.alice = row(ira, alice, "IRA");
    ap.bob = row(ira, bob, "IRA");
    ap.brokerage = row(brokerage, null, "Brokerage");

    const basisRow = (owner: number) =>
      db
        .insert(sqliteSchema.accountBasis)
        .values({
          performanceAccountId: ira,
          ownerPersonId: owner,
          year: 2026,
          contributionBasis: "2000",
          conversionBasis: "1000",
          updatedAt: new Date("2026-03-01T12:00:00Z"),
        })
        .returning()
        .get().id;
    basis.alice = basisRow(alice);
    basis.bob = basisRow(bob);

    db.insert(sqliteSchema.appSettings)
      .values({
        key: "performance_last_updated",
        value: "2026-03-01T12:00:00Z",
      })
      .run();

    // Paycheck setup: $6,000 pre-tax + $2,000 employer to the brokerage.
    const contrib = db
      .insert(sqliteSchema.contributionAccounts)
      .values({
        personId: alice,
        accountType: "brokerage",
        parentCategory: "Portfolio",
        taxTreatment: "after_tax",
        employerMatchType: "fixed_annual",
        employerMatchValue: "2000",
        performanceAccountId: brokerage,
      })
      .returning()
      .get().id;
    const profile = db
      .insert(sqliteSchema.contributionProfiles)
      .values({
        name: "Now",
        contributionActiveFields: {
          contributionAccounts: {
            [contrib]: {
              contributionMethod: "fixed_annual",
              contributionValue: "6000",
            },
          },
        },
      })
      .returning()
      .get().id;
    db.insert(sqliteSchema.appSettings)
      .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: String(profile) })
      .onConflictDoUpdate({
        target: sqliteSchema.appSettings.key,
        set: { value: String(profile) },
      })
      .run();
  });
  afterAll(() => ctx.cleanup());
  // A fill gives an ending balance only while its year is running.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-19T12:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("adds what came in since the last update onto each Performance row", async () => {
    const s = await ctx.caller.investments.listPerformanceSuggestions({
      year: 2026,
    });
    const by = new Map(s.accounts.map((a) => [a.accountPerformanceId, a]));

    // Alice: $500 deposited; the conversion is a move within her own row.
    expect(by.get(ap.alice!)).toMatchObject({
      feed: "linked",
      since: "2026-03-01",
      suggested: {
        employeeContrib: 1300,
        employerContributions: 200,
        rollovers: 0,
        endingBalance: 20500,
      },
    });
    expect(by.get(ap.bob!)?.suggested).toMatchObject({
      employeeContrib: 1100,
      endingBalance: 10300,
    });
    // Brokerage: $1,000 split 3:1 by the paycheck setup; next January's
    // deposit belongs to next year.
    expect(by.get(ap.brokerage!)).toMatchObject({
      added: { employee: 750, employer: 250, estimated: true },
      suggested: {
        employeeContrib: 1550,
        employerContributions: 450,
        endingBalance: 6100,
      },
    });
  });

  it("counts saved this year as recorded plus what's new since the last fill", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00"));
    try {
      const [pace, perf] = await Promise.all([
        ctx.caller.investments.computeSavingsThisYear(),
        ctx.caller.investments.listPerformanceSuggestions({ year: 2026 }),
      ]);
      const brokerage = perf.accounts.find(
        (a) => a.accountPerformanceId === ap.brokerage,
      )!;
      const row = pace.accounts.find(
        (a) => a.performanceAccountId === brokerage.performanceAccountId,
      )!;
      // Recorded $1,000 ($800 + $200 employer) + the $1,000 deposit not yet filled. The plan is
      // once a year, so none of it is due since.
      expect(row).toMatchObject({ saved: 2000, estimated: 0 });
      expect(row.planYear).toBeGreaterThan(0);
      // The total covers the accounts with a paycheck plan.
      expect(pace.total.saved).toBeCloseTo(
        pace.accounts
          .filter((a) => a.planYear > 0)
          .reduce((t, a) => t + a.saved, 0),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers only what a saved fill hasn't counted, late arrivals included", async () => {
    const before = await ctx.caller.investments.listPerformanceSuggestions({
      year: 2026,
    });
    const bobRow = before.accounts.find(
      (a) => a.accountPerformanceId === ap.bob,
    )!;
    await ctx.caller.performance.batchUpdateAccounts({
      accounts: [
        {
          id: ap.bob!,
          totalContributions: "1300",
          employerContributions: "200",
          distributions: "0",
          rollovers: "0",
          fees: "0",
          endingBalance: "10300",
          yearlyGainLoss: "0",
        },
      ],
      simplefinFill: {
        year: 2026,
        counted: { ...bobRow.counted, 999999: "contribution" },
        filled: { [ap.bob!]: bobRow.filledThrough },
      },
    });
    // A row that arrives afterwards, dated before the save.
    addTx(feeds.bRoth!, "late", "2026-03-14", "40", "DEPOSIT");

    const after = await ctx.caller.investments.listPerformanceSuggestions({
      year: 2026,
    });
    const bob = after.accounts.find((a) => a.accountPerformanceId === ap.bob)!;
    // The save moved "last updated" to today, but the row keeps its day.
    expect(bob.since).toBe("2026-03-01");
    expect(bob.added).toMatchObject({ contributions: 40, count: 1 });
  });

  it("adds Roth contributions and conversions to each person's basis, less money taken out", async () => {
    addTx(feeds.bRoth!, "w1", "2026-03-20", "-100", "WITHDRAWAL");
    const s = await ctx.caller.investments.listBasisSuggestions({ year: 2026 });
    const by = new Map(s.accounts.map((a) => [a.ownerPersonId, a]));
    expect(by.get(alice)).toMatchObject({
      accountBasisId: basis.alice,
      added: { contributions: 0, conversions: 500 },
      suggested: {
        contributionBasis: 2000,
        conversionBasis: 1500,
      },
    });
    // Bob: 2,000 + 300 + 40 deposited, 100 out of contributions first.
    expect(by.get(bob)).toMatchObject({
      added: { contributions: 340, conversions: 0, outflow: 100 },
      suggested: {
        contributionBasis: 2240,
        conversionBasis: 1000,
      },
    });
  });

  it("builds on a stored conversion basis below zero as 0, so the suggestion is one a save takes, and names the stored figure", async () => {
    const setConversion = (value: string) =>
      ctx.db
        .update(sqliteSchema.accountBasis)
        .set({ conversionBasis: value })
        .where(eq(sqliteSchema.accountBasis.id, basis.alice!))
        .run();
    setConversion("-500");
    try {
      const s = await ctx.caller.investments.listBasisSuggestions({
        year: 2026,
      });
      const row = s.accounts.find((a) => a.ownerPersonId === alice);
      expect(row?.suggested).toMatchObject({
        contributionBasis: 2000,
        conversionBasis: 500,
      });
      expect(row?.belowZero).toEqual({ conversionBasis: -500 });
      expect(
        s.accounts.find((a) => a.ownerPersonId === bob),
      ).not.toHaveProperty("belowZero");
    } finally {
      setConversion("1000");
    }
  });

  it("records a basis fill so it isn't offered again", async () => {
    const s = await ctx.caller.investments.listBasisSuggestions({ year: 2026 });
    const row = s.accounts.find((a) => a.ownerPersonId === bob)!;
    await ctx.caller.taxBuckets.batchUpdateRothBasis({
      entries: [
        {
          performanceAccountId: row.performanceAccountId,
          ownerPersonId: bob,
          year: 2026,
          contributionBasis: "2240",
          conversionBasis: "1000",
        },
      ],
      simplefinFill: {
        year: 2026,
        baselines: { [row.accountBasisId]: row.baseline },
        counted: row.counted,
      },
    });
    const again = await ctx.caller.investments.listBasisSuggestions({
      year: 2026,
    });
    expect(
      again.accounts.find((a) => a.ownerPersonId === bob)?.added.count,
    ).toBe(0);
  });

  it("suggests snapshot balances from linked accounts", async () => {
    const s = await ctx.caller.investments.listSnapshotSuggestions();
    expect(s.amounts.map((r) => r.amount).sort((x, y) => x - y)).toEqual([
      6100, 9000, 10300, 11500,
    ]);
    expect(s.accounts.every((a) => !a.split)).toBe(true);
  });

  it("counts from the start of the year when a row still holds last year's basis", async () => {
    const alice2026 = (
      await ctx.caller.investments.listBasisSuggestions({ year: 2026 })
    ).accounts.find((a) => a.ownerPersonId === alice)!;
    expect(alice2026.baseline).toBe("2026-03-01");
    ctx.db
      .insert(sqliteSchema.accountBasis)
      .values({
        performanceAccountId: alice2026.performanceAccountId,
        ownerPersonId: alice,
        year: 2025,
        contributionBasis: "2000",
        conversionBasis: "1000",
      })
      .run();
    const again = (
      await ctx.caller.investments.listBasisSuggestions({ year: 2026 })
    ).accounts.find((a) => a.ownerPersonId === alice)!;
    expect(again.baseline).toBe("2025-12-31");
  });

  it("offers no basis fill for a closed year", async () => {
    const closes = sqliteSchema.yearCloseRecords;
    ctx.db.insert(closes).values({ year: 2026 }).run();
    try {
      const { accounts } = await ctx.caller.investments.listBasisSuggestions({
        year: 2026,
      });
      expect(accounts).toEqual([]);
    } finally {
      ctx.db.delete(closes).where(eq(closes.year, 2026)).run();
    }
  });

  it("estimates contributions from the paycheck setup for an account with no feed", async () => {
    const db = ctx.db;
    const hsa = seedPerformanceAccount(db, {
      institution: "Other Bank",
      accountType: "hsa",
      accountLabel: "HSA",
      ownerPersonId: bob,
    });
    const row = db
      .insert(sqliteSchema.accountPerformance)
      .values({
        year: 2026,
        institution: "Other Bank",
        accountLabel: "HSA",
        ownerPersonId: bob,
        beginningBalance: "1000",
        totalContributions: "300",
        employerContributions: "0",
        figuresThrough: "2026-03-01",
        yearlyGainLoss: "0",
        endingBalance: "1300",
        parentCategory: "Retirement",
        performanceAccountId: hsa,
      })
      .returning()
      .get().id;
    const contrib = db
      .insert(sqliteSchema.contributionAccounts)
      .values({
        personId: bob,
        accountType: "hsa",
        taxTreatment: "hsa",
        employerMatchType: "none",
        performanceAccountId: hsa,
      })
      .returning()
      .get().id;
    const profile = db
      .select()
      .from(sqliteSchema.contributionProfiles)
      .all()
      .find((p) => p.name === "Now")!;
    const fields = profile.contributionActiveFields as {
      contributionAccounts: Record<string, Record<string, unknown>>;
    };
    fields.contributionAccounts[contrib] = {
      contributionMethod: "fixed_monthly",
      contributionValue: "100",
    };
    db.update(sqliteSchema.contributionProfiles)
      .set({ contributionActiveFields: fields })
      .where(eq(sqliteSchema.contributionProfiles.id, profile.id))
      .run();

    const s = await ctx.caller.investments.listPerformanceSuggestions({
      year: 2026,
    });
    const hsaRow = s.accounts.find((a) => a.accountPerformanceId === row)!;
    // Known through Mar 1: March to December are ten months of $100.
    expect(hsaRow).toMatchObject({
      feed: "none",
      estimate: { employee: 1000, employer: 0, through: "2026-12-19" },
      suggested: { employeeContrib: 1300 },
    });

    // Saved: a second fill doesn't estimate the same days again.
    await ctx.caller.performance.batchUpdateAccounts({
      accounts: [
        {
          id: row,
          totalContributions: hsaRow.suggested.employeeContrib.toFixed(2),
          employerContributions: "0",
          distributions: "0",
          rollovers: "0",
          fees: "0",
          endingBalance: "1300",
          yearlyGainLoss: "0",
        },
      ],
      simplefinFill: {
        year: 2026,
        counted: {},
        filled: { [row]: hsaRow.filledThrough },
      },
    });
    const again = await ctx.caller.investments.listPerformanceSuggestions({
      year: 2026,
    });
    expect(
      again.accounts.find((a) => a.accountPerformanceId === row)!.estimate,
    ).toMatchObject({
      employee: 0,
    });

    // Linked, but the institution only ever sends a balance: still estimated,
    // with the ending balance from SimpleFIN.
    db.insert(sqliteSchema.simplefinAccounts)
      .values({
        externalAccountId: "hsa-balance-only",
        orgName: "Other Bank",
        accountName: "Health Savings Account",
        lastBalance: "4321",
        linkedPerformanceAccountId: hsa,
      })
      .run();
    db.update(sqliteSchema.accountPerformance)
      .set({ figuresThrough: "2026-03-01" })
      .where(eq(sqliteSchema.accountPerformance.id, row))
      .run();
    const linked = (
      await ctx.caller.investments.listPerformanceSuggestions({ year: 2026 })
    ).accounts.find((a) => a.accountPerformanceId === row)!;
    expect(linked).toMatchObject({
      feed: "linked",
      balanceOnly: true,
      estimate: { employee: 1000 },
      suggested: { endingBalance: 4321 },
    });
  });

  it("ignores an unchecked account everywhere while keeping its link", async () => {
    ctx.db
      .update(sqliteSchema.simplefinAccounts)
      .set({ isIncluded: false })
      .where(eq(sqliteSchema.simplefinAccounts.id, feeds.brk!))
      .run();
    const snap = await ctx.caller.investments.listSnapshotSuggestions();
    expect(snap.amounts.some((r) => r.amount === 6100)).toBe(false);
    const insights = await ctx.caller.investments.computeAccountInsights();
    expect(insights.every((i) => i.live?.total !== 6100)).toBe(true);
    const listed = await ctx.caller.simplefin.listAccounts();
    expect(listed.find((r) => r.id === feeds.brk)).toMatchObject({
      linkedPerformanceAccountId: expect.any(Number),
      change: null,
    });
    ctx.db
      .update(sqliteSchema.simplefinAccounts)
      .set({ isIncluded: true })
      .where(eq(sqliteSchema.simplefinAccounts.id, feeds.brk!))
      .run();
  });

  it("gives live year-to-date per account, split employee / employer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00"));
    try {
      const { loadLiveContributions } =
        await import("@/server/services/investments/live-contributions");
      const perf = await ctx.caller.investments.listPerformanceSuggestions({
        year: 2026,
      });
      const row = perf.accounts.find(
        (a) => a.accountPerformanceId === ap.brokerage,
      )!;
      const { accounts } = await loadLiveContributions(
        ctx.rawDb,
        new Date(),
        readsOf(ctx.rawDb),
      );
      const live = accounts.find(
        (c) => c.performanceAccountId === row.performanceAccountId,
      )!;
      // $800 and $200 in Performance, plus exactly what the Performance fill would add now.
      expect(live.recorded).toEqual({
        contributions: 800 + row.added.employee,
        employerMatch: 200 + row.added.employer,
      });
      expect(row.added.employee + row.added.employer).toBe(1000);
      expect(live.estimated).toEqual({ contributions: 0, employerMatch: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("is for an admin, who closes the year", async () => {
    const { viewerSession } = await import("./setup");
    const other = await createTestCaller(viewerSession);
    try {
      await expect(
        other.caller.investments.listPerformanceSuggestions({ year: 2026 }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      other.cleanup();
    }
  });
});
