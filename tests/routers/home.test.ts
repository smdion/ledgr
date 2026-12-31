/**
 * The household's home is its own record: it counts with or without a mortgage, and stays when its
 * loan goes (CALCULATIONS HH-23). Invented household: $100,000 invested, a $400,000 home.
 */
import "./setup-mocks";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedSnapshot,
  viewerSession,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { assetsRouter } from "@/server/routers/assets";
import { mortgageRouter } from "@/server/routers/mortgage";
import { netWorthRouter } from "@/server/routers/net-worth";

const createTestCaller = createTestCallerFor({
  assets: assetsRouter,
  mortgage: mortgageRouter,
  netWorth: netWorthRouter,
});

const HOME = { purchasePrice: "400000", estimatedValue: null };
const LOAN = {
  name: "Example loan",
  isActive: true,
  principalAndInterest: "1500.00",
  interestRate: "0.05",
  termYears: 30,
  originalLoanAmount: "280000",
  firstPaymentDate: "2020-01-01",
};

describe("the household's home", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;

  beforeEach(async () => {
    ctx = await createTestCaller();
    const account = seedPerformanceAccount(ctx.db, {
      accountLabel: "Retirement",
      institution: "Example Bank",
      accountType: "401k",
    });
    seedSnapshot(ctx.db, "2026-02-01", [
      { performanceAccountId: account, amount: "100000" },
    ]);
    clearSharedBuilds();
  });
  afterEach(() => ctx.cleanup());

  /** The home and net worth on each page that shows them. */
  async function figures() {
    const { result } = await ctx.caller.netWorth.computeSummary();
    const { years } = await ctx.caller.netWorth.listHistory({});
    const { current } = await ctx.caller.assets.computeSummary();
    return {
      netWorth: result?.netWorth,
      thisYearsRow: years.find((y) => y.isCurrent)?.netWorth,
      housePage: current.houseValue,
    };
  }

  it("counts with no mortgage, on every page, and stops when removed", async () => {
    const without = {
      netWorth: 100_000,
      thisYearsRow: 100_000,
      housePage: null,
    };
    expect(await ctx.caller.assets.getHome()).toBeNull();
    expect(await figures()).toEqual(without);
    await ctx.caller.assets.saveHome(HOME);
    expect(await figures()).toEqual({
      netWorth: 500_000,
      thisYearsRow: 500_000,
      housePage: 400_000,
    });
    await ctx.caller.assets.removeHome();
    expect(await figures()).toEqual(without);
  });

  it("a second save changes the one home", async () => {
    await ctx.caller.assets.saveHome(HOME);
    await ctx.caller.assets.saveHome({ ...HOME, estimatedValue: "450000" });
    expect(ctx.db.select().from(schema.homes).all()).toHaveLength(1);
    expect((await figures()).housePage).toBe(450_000);
  });

  it("saved with a first mortgage, it stays when the mortgage is deleted", async () => {
    const loan = await ctx.caller.mortgage.mortgageLoans.create({
      ...LOAN,
      home: HOME,
    });
    expect((await figures()).housePage).toBe(400_000);
    // A form left open from before the home was entered changes nothing of it.
    const second = await ctx.caller.mortgage.mortgageLoans.create({
      ...LOAN,
      home: { ...HOME, purchasePrice: "1" },
    });
    expect((await figures()).housePage).toBe(400_000);
    for (const { id } of [loan!, second!])
      await ctx.caller.mortgage.mortgageLoans.delete({ id });
    expect((await figures()).netWorth).toBe(500_000);
  });

  it("removed from beside its mortgage, it and its equity are missing, not $0", async () => {
    await ctx.caller.mortgage.mortgageLoans.create({ ...LOAN, home: HOME });
    await ctx.caller.assets.removeHome();
    const { current } = await ctx.caller.assets.computeSummary();
    expect(current).toMatchObject({
      hasHouse: true,
      houseValue: null,
      houseEquity: null,
    });
    const { hasHouse, homeEntered } =
      await ctx.caller.netWorth.computeSummary();
    expect({ hasHouse, homeEntered }).toEqual({
      hasHouse: true,
      homeEntered: false,
    });
  });

  it("removed, it drops the budget-app link that fed its value and no other", async () => {
    await ctx.caller.assets.saveHome(HOME);
    const link = (localId: string) => ({
      localId,
      localName: "Example link",
      remoteAccountId: `r-${localId}`,
      syncDirection: "pull" as const,
    });
    ctx.db
      .insert(schema.apiConnections)
      .values({
        service: "ynab",
        config: {},
        accountMappings: [link("cash"), link("home")],
      })
      .run();
    await ctx.caller.assets.removeHome();
    expect(
      ctx.db.select().from(schema.apiConnections).get()!.accountMappings,
    ).toEqual([link("cash")]);
  });

  it("refuses a home with no price or a negative one, and a viewer's edit", async () => {
    for (const purchasePrice of ["", "-1"])
      await expect(
        ctx.caller.assets.saveHome({ ...HOME, purchasePrice }),
      ).rejects.toThrow();
    const viewer = await createTestCaller(viewerSession);
    try {
      await expect(viewer.caller.assets.saveHome(HOME)).rejects.toThrow();
      await expect(viewer.caller.assets.removeHome()).rejects.toThrow();
      expect(await viewer.caller.assets.getHome()).toBeNull();
    } finally {
      viewer.cleanup();
    }
  });
});
