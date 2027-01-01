/**
 * Benchmarks holdings overview and fund-facts actions. Tiingo and SEC are
 * mocked; funds, accounts and values are invented.
 */
import { geometricMean } from "@/lib/pure/simulation/random";
import "./setup-mocks";
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { and, eq } from "drizzle-orm";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import type { CompositionBucket } from "@/lib/config/enum-values";

vi.mock("@/server/services/investments/market-prices", () => ({
  readLatestMarketCloses: vi.fn(
    async (_db: unknown, tickers: string[]) =>
      new Map(
        tickers
          .filter((t) => t === "EXSTX")
          .map((t) => [t, { date: "2026-10-09", close: 50 }]),
      ),
  ),
  readBenchmarkMonthlyPrices: vi.fn(async () => new Map()),
}));
const syncCalls = vi.hoisted(() => ({ ids: [] as number[][] }));
vi.mock("@/server/services/investments/sec-facts", () => ({
  syncSecurityFacts: vi.fn(
    async (_db: unknown, opts: { securityIds?: number[] }) => {
      syncCalls.ids.push(opts.securityIds ?? []);
      return {
        checked: 1,
        updated: 2,
        unresolved: 0,
        stoppedBySec: false,
        errors: [],
      };
    },
  ),
}));

import { createTestCallerFor, viewerSession, seedProfilePlan } from "./setup";
import { clearSimulationPresets } from "../helpers/db-harness";
import { investmentsRouter } from "@/server/routers/investments";
import { settingsRouter } from "@/server/routers/settings";

const createTestCaller = createTestCallerFor({
  investments: investmentsRouter,
  settings: settingsRouter,
});

describe("fund facts", () => {
  let linkedPerf: number;
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  const id: Record<string, number> = {};

  beforeAll(async () => {
    ctx = await createTestCaller();
    const db = ctx.db;
    clearSimulationPresets(db);
    const cls = (
      name: string,
      bucket: CompositionBucket | null,
      sortOrder: number,
    ) => {
      const classId = db
        .insert(sqliteSchema.assetClassParams)
        .values({ name, meanReturn: "0.07", stdDev: "0.15", sortOrder })
        .returning()
        .get().id;
      if (bucket)
        db.insert(sqliteSchema.assetClassBuckets)
          .values({ bucket, assetClassId: classId })
          .run();
      return classId;
    };
    id.stocks = cls("Example Stocks", "us_equity", 1);
    id.bonds = cls("Example Bonds", "us_bond", 2);
    id.spare = cls("Example Spare", null, 3);
    const person = db
      .insert(sqliteSchema.people)
      .values({
        name: "Example Person",
        dateOfBirth: "1986-01-01",
        isPrimaryUser: true,
      })
      .returning()
      .get().id;
    // The target: the active Retirement Profile's own Custom glide path. Its plan's 3%
    // inflation goes on top of the mix's return.
    id.profile = db
      .insert(sqliteSchema.retirementProfiles)
      .values({ name: "Example Plan", growthChoice: "custom", isActive: true })
      .returning()
      .get().id;
    await seedProfilePlan(db, id.profile, person, "0.03");
    db.insert(sqliteSchema.retirementProfileGlidePaths)
      .values(
        [
          [30, id.stocks, "0.9"],
          [30, id.bonds, "0.1"],
          [50, id.stocks, "0.7"],
          [50, id.bonds, "0.3"],
        ].map(([age, assetClassId, allocation]) => ({
          profileId: id.profile!,
          age: Number(age),
          assetClassId: Number(assetClassId),
          allocation: String(allocation),
        })),
      )
      .run();
    // Allocation counts only SimpleFIN accounts linked to a Ledgr account.
    linkedPerf = db
      .insert(sqliteSchema.performanceAccounts)
      .values({
        institution: "Example Bank",
        accountType: "ira",
        displayName: "Example Retirement Account",
        ownershipType: "individual",
        parentCategory: "Retirement",
      })
      .returning()
      .get().id;
    const account = db
      .insert(sqliteSchema.simplefinAccounts)
      .values({
        externalAccountId: "sf-1",
        orgName: "Example Bank",
        accountName: "Example IRA",
        lastBalance: "0",
        linkedPerformanceAccountId: linkedPerf,
      })
      .returning()
      .get().id;
    const sec = (
      key: string,
      values: Partial<typeof sqliteSchema.securities.$inferInsert>,
    ) => {
      id[key] = db
        .insert(sqliteSchema.securities)
        .values({
          name: key,
          kind: "mutual_fund",
          institution: "Example Bank",
          sourceDescription: key,
          ...values,
        })
        .returning()
        .get().id;
      db.insert(sqliteSchema.holdingObservations)
        .values({
          simplefinAccountId: account,
          securityId: id[key]!,
          asOf: "2026-10-09",
          shares: "100",
          reportedMarketValue: "1000.00",
          source: "simplefin",
        })
        .run();
    };
    sec("stock", { ticker: "EXSTX", factsBasis: "exact" });
    sec("plan", {
      sourceSymbol: "ZZQX", // the institution's own code, not a ticker
      factsBasis: "standin",
      factsSeriesId: "S9",
      factsSeriesName: "Example Registered Twin Fund",
    });
    db.insert(sqliteSchema.securityFacts)
      .values([
        {
          securityId: id.stock!,
          source: "sec_nport",
          asOf: "2026-06-30",
          usEquityPct: "0.800000",
          usBondPct: "0.100000",
          intlBondPct: "0.100000",
          coverage: "1.000000",
        },
        {
          securityId: id.stock!,
          source: "sec_ncsr",
          asOf: "2026-03-01",
          expenseRatio: "0.001000",
        },
      ])
      .run();
  });
  afterAll(() => ctx.cleanup());

  it("counts linked accounts only, naming them the way the rest of the app does", async () => {
    const linked = await ctx.caller.investments.getHoldingsOverview();
    expect(linked.accounts[0]!.label).toBe("Example Retirement Account");
    expect(linked.unlinkedAccounts).toEqual([]);
    // Unlinked: left out of the mix and costs, listed with its feed name.
    ctx.db
      .update(sqliteSchema.simplefinAccounts)
      .set({ linkedPerformanceAccountId: null })
      .run();
    const unlinked = await ctx.caller.investments.getHoldingsOverview();
    expect(unlinked.accounts).toEqual([]);
    expect(unlinked.allocation.total).toBe(0);
    expect(unlinked.unlinkedAccounts).toEqual([
      expect.objectContaining({ label: "Example Bank Example IRA" }),
    ]);
    ctx.db
      .update(sqliteSchema.simplefinAccounts)
      .set({ linkedPerformanceAccountId: linkedPerf })
      .run();
  });

  it("compares with the active Retirement Profile's glide path at the primary person's age", async () => {
    const o = await ctx.caller.investments.getHoldingsOverview();
    expect(o.targetGlidePath).toEqual({
      key: "custom",
      label: "Custom",
      mixIssue: "none",
      source: null,
      profile: { id: id.profile, name: "Example Plan" },
    });
    const target = (assetClassId: number) =>
      o.allocation.rows.find((r) => r.assetClassId === assetClassId)!.targetPct;
    // Age 40, halfway from 90/10 at 30 to 70/30 at 50.
    expect(o.age).toBe(40);
    expect(target(id.stocks!)).toBeCloseTo(0.8);
    expect(target(id.bonds!)).toBeCloseTo(0.2);
  });

  it("gives no target when the profile's glide path can't be used, and names why", async () => {
    const r = sqliteSchema.retirementProfileGlidePaths;
    const stocksAt30 = and(
      eq(r.profileId, id.profile!),
      eq(r.age, 30),
      eq(r.assetClassId, id.stocks!),
    );
    // Age 30 now adds up to 60%.
    ctx.db.update(r).set({ allocation: "0.5" }).where(stocksAt30).run();
    const o = await ctx.caller.investments.getHoldingsOverview();
    expect(o.targetGlidePath.mixIssue).toBe("off_100");
    expect(o.glidePath).toEqual([]);
    expect(o.allocation.rows.every((row) => row.targetPct === null)).toBe(true);
    expect(o.mix.leads).toBe("none");
    ctx.db.update(r).set({ allocation: "0.9" }).where(stocksAt30).run();
  });

  it("values holdings at today's close when priced, else as reported", async () => {
    const o = await ctx.caller.investments.getHoldingsOverview();
    const rows = o.accounts[0]!.holdings;
    // Two funds of real size: the account gets a rollup (the plan fund's
    // mix and fee aren't known, so they cover the stock fund only).
    expect(o.accounts[0]!.rollup).toMatchObject({
      coverage: expect.closeTo(5000 / 6000, 5),
      cost: { expenseRatio: expect.closeTo(0.001, 6) },
    });
    expect(o.accounts[0]!.rollup!.mix!.us_equity).toBeCloseTo(0.8);
    expect(rows.find((r) => r.securityId === id.stock)).toMatchObject({
      value: 5000,
      valueBasis: "priced",
      valuedOn: "2026-10-09",
    });
    expect(rows.find((r) => r.securityId === id.plan)).toMatchObject({
      value: 1000,
      valueBasis: "reported",
      standInPending: true,
      factsSeriesName: "Example Registered Twin Fund",
      symbol: "ZZQX",
      symbolConfirmed: false,
    });
    expect(rows.find((r) => r.securityId === id.stock)).toMatchObject({
      symbol: "EXSTX",
      symbolConfirmed: true,
    });
  });

  it("adds up the mix, compares with the engine's interpolated target, and costs it", async () => {
    const o = await ctx.caller.investments.getHoldingsOverview();
    const stocks = o.allocation.rows.find((r) => r.assetClassId === id.stocks)!;
    expect(stocks.value).toBeCloseTo(4000);
    expect(stocks.targetPct).not.toBeNull();
    expect(o.allocation.unmapped).toEqual([
      { bucket: "intl_bond", value: 500 },
    ]);
    expect(o.allocation.unknown).toBeCloseTo(1000);
    expect(o.cost).toMatchObject({ yearlyCost: 5 });
    expect(o.cost.coveredShare).toBeCloseTo(5000 / 6000);
    // Every class here is 7% ± 15% with no correlation stored: the mix's
    // deviation is 15% × √Σw², and it compounds at that blend's median rate,
    // above one class's own (diversification lowers the drag). The plan's 3% goes on top.
    const held = o.allocation.rows.map((r) => r.value);
    const total = held.reduce((s, v) => s + v, 0);
    const spread =
      0.15 * Math.sqrt(held.reduce((s, v) => s + (v / total) ** 2, 0));
    expect(o.expectedReturn).toBeCloseTo(
      (1 + geometricMean(0.07, spread)) * 1.03 - 1,
      10,
    );
    expect(o.expectedReturn!).toBeGreaterThan(
      (1 + geometricMean(0.07, 0.15)) * 1.03 - 1,
    );
  });

  it("names a linked account with a balance and no holdings, and counts it once its funds are in Holding History", async () => {
    const db = ctx.db;
    const perf = db
      .insert(sqliteSchema.performanceAccounts)
      .values({
        institution: "Example Bank",
        accountType: "hsa",
        displayName: "Example Health Account",
        ownershipType: "individual",
        parentCategory: "Retirement",
      })
      .returning()
      .get().id;
    const feed = db
      .insert(sqliteSchema.simplefinAccounts)
      .values({
        externalAccountId: "sf-silent",
        orgName: "Example Bank",
        accountName: "Example HSA",
        lastBalance: "10000",
        lastBalanceDate: new Date("2026-10-09T17:00:00Z"),
        linkedPerformanceAccountId: perf,
      })
      .returning()
      .get().id;
    try {
      const before = await ctx.caller.investments.getHoldingsOverview();
      expect(before.withoutHoldings).toEqual([
        {
          simplefinAccountId: feed,
          label: "Example Health Account",
          total: 10000,
        },
      ]);
      expect(before.allocation.total).toBeCloseTo(6000);

      // An entry that ended doesn't say what it holds today.
      const entry = {
        performanceAccountId: perf,
        start: "2020-01-01",
        notes: null,
        weights: [
          { securityId: id.stock!, weight: 0.6 },
          { securityId: id.plan!, weight: 0.4 },
        ],
      };
      const { id: period } = await ctx.caller.investments.saveHoldingPeriod({
        ...entry,
        id: null,
        end: "2020-12-31",
      });
      const ended = await ctx.caller.investments.getHoldingsOverview();
      expect(ended.withoutHoldings).toHaveLength(1);

      await ctx.caller.investments.saveHoldingPeriod({
        ...entry,
        id: period,
        end: null,
      });
      const after = await ctx.caller.investments.getHoldingsOverview();
      expect(after.withoutHoldings).toEqual([]);
      const account = after.accounts.find((a) => a.simplefinAccountId === feed);
      expect(account).toMatchObject({ total: 10000, uninvestedCash: null });
      // 60% of the $10,000 balance, though the fund has a daily price: no share count to price.
      expect(account!.holdings[0]).toMatchObject({
        securityId: id.stock,
        value: 6000,
        shares: null,
        valueBasis: "entered",
        valuedOn: "2026-10-09",
      });
      // $6,000 reported and $10,000 entered; US stocks are 80% of the stock fund's $11,000.
      expect(after.allocation.total).toBeCloseTo(16000);
      expect(
        after.allocation.rows.find((r) => r.assetClassId === id.stocks)!.value,
      ).toBeCloseTo(8800);
      expect(after.cost.yearlyCost).toBeCloseTo(11);
      await ctx.caller.investments.deleteHoldingPeriod({ id: period! });
    } finally {
      db.delete(sqliteSchema.simplefinAccounts)
        .where(eq(sqliteSchema.simplefinAccounts.id, feed))
        .run();
      db.delete(sqliteSchema.performanceAccounts)
        .where(eq(sqliteSchema.performanceAccounts.id, perf))
        .run();
    }
  });

  it("leaves money linked to an inactive class out of the mix's return, and names it", async () => {
    const setBondsActive = (isActive: boolean) =>
      ctx.db
        .update(sqliteSchema.assetClassParams)
        .set({ isActive })
        .where(eq(sqliteSchema.assetClassParams.id, id.bonds!))
        .run();
    setBondsActive(false);
    try {
      const o = await ctx.caller.investments.getHoldingsOverview();
      // The bond money is named as left out, not weighted at 0%: the stocks
      // left are the whole mix, so it compounds at one class's own rate.
      expect(o.allocation.unmapped).toContainEqual({
        bucket: "us_bond",
        value: expect.any(Number),
      });
      expect(o.expectedReturn).toBeCloseTo(
        (1 + geometricMean(0.07, 0.15)) * 1.03 - 1,
        10,
      );
    } finally {
      setBondsActive(true);
    }
  });

  it("takes the mix's return from the classes the profile's Simulation draws from", async () => {
    const classes = sqliteSchema.assetClassParams;
    const settings = sqliteSchema.appSettings;
    const profiles = sqliteSchema.retirementProfiles;
    const overridesKey = "mc_asset_class_overrides";
    const setBondsActive = (isActive: boolean) =>
      ctx.db
        .update(classes)
        .set({ isActive })
        .where(eq(classes.id, id.bonds!))
        .run();
    const setStocks = (values: Partial<typeof classes.$inferInsert>) =>
      ctx.db
        .update(classes)
        .set(values)
        .where(eq(classes.id, id.stocks!))
        .run();
    const setReturns = (returnSource: "history" | "forecast") =>
      ctx.db
        .update(profiles)
        .set({ returnSource })
        .where(eq(profiles.id, id.profile!))
        .run();
    // Stocks alone, as a shipped class Vanguard covers: one class compounds at its own rate.
    setBondsActive(false);
    setStocks({
      name: "US Equities",
      meanReturn: "0.066",
      kind: "compounded",
      source: "Ledgr, market history",
    });
    try {
      const history = await ctx.caller.investments.getHoldingsOverview();
      expect(history.expectedReturn).toBeCloseTo(1.066 * 1.03 - 1, 8);
      // Vanguard's 6.0% includes 2.0% inflation: 1.06 / 1.02 above it, then the plan's 3%.
      setReturns("forecast");
      const forecast = await ctx.caller.investments.getHoldingsOverview();
      expect(forecast.expectedReturn).toBeCloseTo((1.06 / 1.02) * 1.03 - 1, 8);
      // The household's saved change to the class wins, as in the Simulation.
      ctx.db
        .insert(settings)
        .values({
          key: overridesKey,
          value: [{ id: id.stocks!, compoundedReturn: 0.05 }],
        })
        .run();
      const changed = await ctx.caller.investments.getHoldingsOverview();
      expect(changed.expectedReturn).toBeCloseTo(1.05 * 1.03 - 1, 8);
    } finally {
      ctx.db.delete(settings).where(eq(settings.key, overridesKey)).run();
      setReturns("history");
      setStocks({
        name: "Example Stocks",
        meanReturn: "0.07",
        kind: null,
        source: null,
      });
      setBondsActive(true);
    }
  });

  it("checks a suggested stand-in's filings at most hourly, unless the last check failed", async () => {
    const setPreview = (checkedAt: Date, error: string | null) =>
      ctx.db
        .update(sqliteSchema.securities)
        .set({
          standinPreview: {
            coverage: 0.9,
            mix: null,
            expenseRatio: 0.001,
            asOf: "2026-06-30",
            checkedAt: checkedAt.toISOString(),
            error,
          },
        })
        .where(eq(sqliteSchema.securities.id, id.plan!))
        .run();
    const check = () =>
      ctx.caller.investments.checkStandIn({ securityId: id.plan! });
    const calls = syncCalls.ids.length;

    setPreview(new Date(), null);
    expect(await check()).toMatchObject({ checked: false });
    expect(syncCalls.ids).toHaveLength(calls);

    setPreview(new Date(), "Unreadable report");
    expect(await check()).toMatchObject({ checked: true });
    expect(syncCalls.ids.at(-1)).toEqual([id.plan]);

    setPreview(new Date(Date.now() - 2 * 60 * 60 * 1000), null);
    expect(await check()).toMatchObject({ checked: true });

    // Only a suggestion waiting for an answer can be checked.
    await expect(
      ctx.caller.investments.checkStandIn({ securityId: id.stock! }),
    ).rejects.toThrow(/No suggested stand-in/);
  });

  it("confirms a stand-in and fetches its facts right away", async () => {
    await ctx.caller.investments.confirmStandIn({ securityId: id.plan! });
    expect(syncCalls.ids.at(-1)).toEqual([id.plan]);
    const s = ctx.db
      .select()
      .from(sqliteSchema.securities)
      .where(eq(sqliteSchema.securities.id, id.plan!))
      .get()!;
    expect(s.standinConfirmedAt).not.toBeNull();
  });

  it("stopping a stand-in removes its facts, keeps the household's, and isn't re-suggested", async () => {
    ctx.db
      .insert(sqliteSchema.securityFacts)
      .values([
        {
          securityId: id.plan!,
          source: "sec_ncsr",
          asOf: "2026-05-01",
          expenseRatio: "0.003000",
          secSeriesId: "S9",
        },
        {
          securityId: id.plan!,
          source: "user",
          asOf: "2026-01-02",
          expenseRatio: "0.000500",
        },
      ])
      .run();
    await ctx.caller.investments.rejectStandIn({ securityId: id.plan! });
    const s = ctx.db
      .select()
      .from(sqliteSchema.securities)
      .where(eq(sqliteSchema.securities.id, id.plan!))
      .get()!;
    expect(s).toMatchObject({
      factsBasis: "none",
      factsSeriesId: null,
      standinConfirmedAt: null,
    });
    const left = ctx.db
      .select()
      .from(sqliteSchema.securityFacts)
      .where(eq(sqliteSchema.securityFacts.securityId, id.plan!))
      .all();
    expect(left.map((r) => r.source)).toEqual(["user"]);
  });

  it("can look for a stand-in again after 'not a match'", async () => {
    const r = await ctx.caller.investments.findStandIn({
      securityId: id.plan!,
    });
    expect(syncCalls.ids.at(-1)).toEqual([id.plan]);
    expect(r.stoppedBySec).toBe(false);
    const s = ctx.db
      .select()
      .from(sqliteSchema.securities)
      .where(eq(sqliteSchema.securities.id, id.plan!))
      .get()!;
    expect(s.factsBasis).toBeNull();
  });

  it("takes the household's own facts, and rejects a mix that doesn't add up", async () => {
    await expect(
      ctx.caller.investments.setUserFacts({
        securityId: id.plan!,
        composition: { us_equity: 0.5 },
      }),
    ).rejects.toThrow(/100%/);
    await ctx.caller.investments.setUserFacts({
      securityId: id.plan!,
      expenseRatio: 0.0025,
      composition: { us_equity: 0.6, intl_equity: 0.4 },
    });
    const o = await ctx.caller.investments.getHoldingsOverview();
    const plan = o.accounts[0]!.holdings.find((r) => r.securityId === id.plan)!;
    expect(plan.facts.expenseRatio).toMatchObject({
      value: 0.0025,
      fromUser: true,
    });
    expect(o.allocation.unknown).toBeCloseTo(0);
  });

  it("entering only a fee keeps the household's mix, and each part can be cleared", async () => {
    await ctx.caller.investments.setUserFacts({
      securityId: id.plan!,
      expenseRatio: 0.0007,
    });
    let plan = (
      await ctx.caller.investments.getHoldingsOverview()
    ).accounts[0]!.holdings.find((r) => r.securityId === id.plan)!;
    expect(plan.facts.expenseRatio?.value).toBeCloseTo(0.0007);
    expect(plan.facts.composition?.fromUser).toBe(true);
    await ctx.caller.investments.clearUserFacts({
      securityId: id.plan!,
      part: "expenseRatio",
    });
    plan = (
      await ctx.caller.investments.getHoldingsOverview()
    ).accounts[0]!.holdings.find((r) => r.securityId === id.plan)!;
    expect(plan.facts.expenseRatio).toBeNull();
    expect(plan.facts.composition?.fromUser).toBe(true);
    await ctx.caller.investments.clearUserFacts({
      securityId: id.plan!,
      part: "composition",
    });
    const rows = ctx.db
      .select()
      .from(sqliteSchema.securityFacts)
      .where(eq(sqliteSchema.securityFacts.securityId, id.plan!))
      .all();
    expect(rows.filter((r) => r.source === "user")).toHaveLength(0);
  });

  it("counts several fund categories toward one asset class, each toward one", async () => {
    const link = (bucket: CompositionBucket, assetClassId: number | null) =>
      ctx.caller.investments.linkCompositionBucket({ bucket, assetClassId });
    const overview = () => ctx.caller.investments.getHoldingsOverview();
    const row = async (classId: number) =>
      (await overview()).allocation.rows.find(
        (r) => r.assetClassId === classId,
      )!;

    const before = (await row(id.bonds!)).value;
    const category = async (b: CompositionBucket) =>
      (await overview()).allocation.categories.find((c) => c.bucket === b)!;
    // Every major category is listed, linked or not ("other" isn't).
    expect(
      (await overview()).allocation.categories.map((c) => c.bucket),
    ).toEqual([
      "us_equity",
      "intl_equity",
      "us_bond",
      "intl_bond",
      "tips",
      "cash",
    ]);
    expect(await category("intl_bond")).toEqual({
      bucket: "intl_bond",
      value: 500,
      assetClassId: null,
    });
    await link("intl_bond", id.bonds!);
    expect((await category("intl_bond")).assetClassId).toBe(id.bonds);
    expect(await row(id.bonds!)).toMatchObject({
      buckets: ["us_bond", "intl_bond"],
      value: expect.closeTo(before + 500, 5),
    });
    expect((await overview()).allocation.unmapped).toEqual([]);

    // A category moves rather than counting twice.
    await link("intl_bond", id.spare!);
    expect((await row(id.bonds!)).buckets).toEqual(["us_bond"]);
    expect((await row(id.spare!)).buckets).toEqual(["intl_bond"]);

    await link("intl_bond", null);
    expect((await overview()).allocation.unmapped).toEqual([
      { bucket: "intl_bond", value: 500 },
    ]);

    await expect(link("intl_bond", 999_999)).rejects.toThrow(
      /No such asset class/,
    );
  });

  it("lets a viewer read them, and only an admin change one", async () => {
    const other = await createTestCaller(viewerSession);
    try {
      await expect(
        other.caller.investments.getHoldingsOverview(),
      ).resolves.toBeDefined();
      await expect(
        other.caller.investments.setUserFacts({
          securityId: 1,
          expenseRatio: 0.001,
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      other.cleanup();
    }
  });

  it("uninvested cash: the same-day feed balance less the reported positions", async () => {
    const setBalance = (balance: string, day: string) =>
      ctx.db
        .update(sqliteSchema.simplefinAccounts)
        .set({
          lastBalance: balance,
          lastBalanceDate: new Date(`${day}T12:00:00Z`),
        })
        .run();
    setBalance("2600", "2026-10-09");
    const same = await ctx.caller.investments.getHoldingsOverview();
    expect(same.accounts[0]!.accountType).toBe("ira");
    expect(same.accounts[0]!.uninvestedCash).toBe(600);
    // A balance from another day can't be compared with the positions.
    setBalance("2600", "2026-10-12");
    const other = await ctx.caller.investments.getHoldingsOverview();
    expect(other.accounts[0]!.uninvestedCash).toBeNull();
  });

  it("a holding with no price and no reported value is absent, never $0", async () => {
    const before = await ctx.caller.investments.getHoldingsOverview();
    const account = ctx.db.select().from(sqliteSchema.simplefinAccounts).get()!;
    const lost = ctx.db
      .insert(sqliteSchema.securities)
      .values({
        name: "Example Unpriced Fund",
        kind: "mutual_fund",
        institution: "Example Bank",
        sourceDescription: "Example Unpriced Fund",
        sourceSymbol: "ZZUP",
      })
      .returning()
      .get().id;
    ctx.db
      .insert(sqliteSchema.holdingObservations)
      .values({
        simplefinAccountId: account.id,
        securityId: lost,
        asOf: "2026-10-09",
        shares: "40",
        reportedMarketValue: null,
        source: "simplefin",
      })
      .run();
    ctx.db
      .update(sqliteSchema.simplefinAccounts)
      .set({
        lastBalance: "2600",
        lastBalanceDate: new Date("2026-10-09T12:00:00Z"),
      })
      .run();
    const o = await ctx.caller.investments.getHoldingsOverview();
    const a = o.accounts[0]!;
    expect(a.holdings.map((h) => h.securityId)).not.toContain(lost);
    expect(o.unvalued).toEqual([
      {
        simplefinAccountId: account.id,
        securityId: lost,
        symbol: "ZZUP",
        name: "Example Unpriced Fund",
        shares: 40,
        label: a.label,
      },
    ]);
    expect(a.total).toBe(before.accounts[0]!.total);
    expect(o.allocation.total).toBe(before.allocation.total);
    // Its money is unknown, so the feed balance less the positions isn't cash.
    expect(a.uninvestedCash).toBeNull();
  });
});
