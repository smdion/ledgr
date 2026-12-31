/**
 * Performance's totals after an edit to a year's money:
 *  - an open year and a closed one are both added up from the accounts' records, with the recorded
 *    history (money no account's record holds) beside them;
 *  - a return typed over the formula goes back to it once that year's money is edited;
 *  - money typed for a category's year gives way to an account that joins it while the year is open;
 *  - a snapshot only sets ending balances when it's its year's latest and the year isn't closed.
 */
import "./setup-mocks";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedSnapshot,
} from "./setup";
import { seedClosedYears, seedHistory } from "../helpers/history-seed";
import { refreshSnapshotYearDerivatives } from "@/server/services/net-worth/snapshot-derivatives";
import { performanceRouter } from "@/server/routers/performance";

const createTestCaller = createTestCallerFor({
  performance: performanceRouter,
});

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
let t: Ctx;
let k401: number;
let brokerage: number;

const flows = {
  totalContributions: "0",
  employerContributions: "0",
  distributions: "0",
  fees: "0",
  rollovers: "0",
};

function acctRow(
  year: number,
  performanceAccountId: number,
  v: Partial<typeof schema.accountPerformance.$inferInsert>,
) {
  return t.db
    .insert(schema.accountPerformance)
    .values({
      year,
      institution: "Inst",
      accountLabel: `acct ${performanceAccountId}`,
      parentCategory: "Retirement",
      performanceAccountId,
      beginningBalance: "0",
      yearlyGainLoss: "0",
      endingBalance: "0",
      ...flows,
      ...v,
    })
    .returning({ id: schema.accountPerformance.id })
    .get().id;
}

/** A total as the Performance page shows it now. */
const row = async (year: number, category: string) =>
  (await t.caller.performance.computeSummary()).annualRows.find(
    (r) => r.year === year && r.category === category,
  );

const history = (year: number, category: string) =>
  t.db
    .select()
    .from(schema.performanceHistory)
    .where(
      and(
        eq(schema.performanceHistory.year, year),
        eq(schema.performanceHistory.category, category),
      ),
    )
    .get();

beforeEach(async () => {
  t = await createTestCaller();
  k401 = seedPerformanceAccount(t.db, {
    accountType: "401k",
    accountLabel: "K",
  });
  brokerage = seedPerformanceAccount(t.db, {
    accountType: "brokerage",
    parentCategory: "Portfolio",
    accountLabel: "B",
  });
});
afterEach(() => t.cleanup());

describe("a closed year follows its accounts", () => {
  let brokerageRow: number;

  beforeEach(() => {
    seedClosedYears(t.db, 2030);
    acctRow(2030, k401, {
      beginningBalance: "1000",
      yearlyGainLoss: "100",
      endingBalance: "1100",
    });
    brokerageRow = acctRow(2030, brokerage, {
      beginningBalance: "500",
      totalContributions: "300",
      yearlyGainLoss: "200",
      endingBalance: "1000",
    });
    acctRow(2031, brokerage, {
      beginningBalance: "1000",
      yearlyGainLoss: "60",
      endingBalance: "1060",
    });
    // The 401(k)'s earlier gains; a typed Brokerage return; and a $50 gain only Portfolio's own
    // total held, with its earlier money and a typed return.
    seedHistory(t.db, {
      year: 2030,
      category: "401k/IRA",
      lifetimeGains: "5000",
    });
    seedHistory(t.db, {
      year: 2030,
      category: "Brokerage",
      annualReturnPct: "0.3",
    });
    seedHistory(t.db, {
      year: 2030,
      category: "Portfolio",
      yearlyGainLoss: "50",
      annualReturnPct: "0.2",
      lifetimeGains: "4000",
      lifetimeContributions: "40000",
    });
  });

  it("shows the accounts, the history beside them and the typed returns", async () => {
    expect(await row(2030, "401k/IRA")).toMatchObject({ lifetimeGains: 5100 });
    expect(await row(2030, "Brokerage")).toMatchObject({
      endingBalance: 1000,
      annualReturnPct: 0.3,
      lifetimeGains: 200,
    });
    expect(await row(2030, "Portfolio")).toMatchObject({
      yearlyGainLoss: 350,
      endingBalance: 2100,
      annualReturnPct: 0.2,
      lifetimeGains: 9350,
      lifetimeContributions: 40300,
    });
  });

  it("an account edit moves its category, Portfolio and later lifetimes, and clears their typed returns", async () => {
    await t.caller.performance.updateAccount({
      id: brokerageRow,
      endingBalance: "925",
      yearlyGainLoss: "125",
    });

    const b = await row(2030, "Brokerage");
    expect(b).toMatchObject({
      endingBalance: 925,
      yearlyGainLoss: 125,
      lifetimeGains: 125,
    });
    // $500, and half the $300 put in.
    expect(b!.annualReturnPct).toBeCloseTo(125 / 650, 10);
    // It held nothing else.
    expect(history(2030, "Brokerage")).toBeUndefined();

    const p = await row(2030, "Portfolio");
    expect(p).toMatchObject({
      yearlyGainLoss: 275,
      endingBalance: 2025,
      lifetimeGains: 9275,
      lifetimeContributions: 40300,
    });
    expect(p!.annualReturnPct).toBeCloseTo(275 / 1650, 10);

    expect(await row(2031, "Brokerage")).toMatchObject({ lifetimeGains: 185 });
    expect(await row(2031, "Portfolio")).toMatchObject({ lifetimeGains: 9335 });
    expect(await row(2030, "401k/IRA")).toMatchObject({ lifetimeGains: 5100 });
  });

  it("refuses to type over a category that has accounts", async () => {
    await expect(
      t.caller.performance.updateAnnual({
        id: history(2030, "Brokerage")!.id,
        yearlyGainLoss: "125",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await row(2030, "Brokerage"))!.id).toBe(-1);
  });

  it("an edit to a category no account stands behind moves it, Portfolio and later lifetimes", async () => {
    seedHistory(t.db, {
      year: 2030,
      category: "HSA",
      beginningBalance: "400",
      totalContributions: "100",
      yearlyGainLoss: "50",
      endingBalance: "550",
      annualReturnPct: "0.1",
      lifetimeGains: "250",
      lifetimeContributions: "800",
    });
    const { id } = (await row(2030, "HSA"))!;
    await t.caller.performance.updateAnnual({
      id,
      totalContributions: "150",
      yearlyGainLoss: "70",
      endingBalance: "620",
    });

    const h = await row(2030, "HSA");
    expect(h).toMatchObject({
      endingBalance: 620,
      lifetimeGains: 320,
      lifetimeContributions: 950,
    });
    expect(h!.annualReturnPct).toBeCloseTo(70 / 475, 10);
    const p = await row(2030, "Portfolio");
    expect(p).toMatchObject({
      totalContributions: 450,
      yearlyGainLoss: 420,
      endingBalance: 2720,
      lifetimeGains: 9670,
      lifetimeContributions: 41250,
    });
    // $1,900, and half the $450 put in.
    expect(p!.annualReturnPct).toBeCloseTo(420 / 2125, 10);
    expect(await row(2031, "Portfolio")).toMatchObject({
      lifetimeGains: 9730,
      lifetimeContributions: 41250,
    });
    expect(await row(2030, "Brokerage")).toMatchObject({
      annualReturnPct: 0.3,
    });
  });

  it("an edit that changes nothing keeps the typed returns", async () => {
    await t.caller.performance.updateAccount({
      id: brokerageRow,
      endingBalance: "1000",
    });
    expect(await row(2030, "Portfolio")).toMatchObject({
      yearlyGainLoss: 350,
      annualReturnPct: 0.2,
    });
    expect(await row(2030, "Brokerage")).toMatchObject({
      annualReturnPct: 0.3,
    });
  });

  it("an account changing type moves its figures between categories; Portfolio holds", async () => {
    await t.caller.performance.performanceAccounts.update({
      id: brokerage,
      institution: "Inst",
      accountType: "ira",
      ownershipType: "individual",
      parentCategory: "Retirement",
    });
    expect(await row(2030, "Brokerage")).toBeUndefined();
    expect(await row(2030, "401k/IRA")).toMatchObject({ endingBalance: 2100 });
    // Its typed return too: none of its money moved.
    expect(await row(2030, "Portfolio")).toMatchObject({
      endingBalance: 2100,
      annualReturnPct: 0.2,
    });
  });
});

describe("an open year follows its accounts", () => {
  it("by account type, rollovers included", async () => {
    const id = acctRow(2032, brokerage, {
      beginningBalance: "100",
      endingBalance: "100",
      parentCategory: "Portfolio",
    });
    acctRow(2032, k401, { beginningBalance: "1000", endingBalance: "1000" });
    seedHistory(t.db, {
      year: 2031,
      category: "Brokerage",
      lifetimeGains: "10",
      lifetimeContributions: "5",
    });

    await t.caller.performance.batchUpdateAccounts({
      accounts: [
        {
          id,
          totalContributions: "50",
          employerContributions: "0",
          distributions: "0",
          rollovers: "400",
          fees: "0",
          endingBalance: "600",
          yearlyGainLoss: "50",
        },
      ],
    });

    expect(await row(2032, "Brokerage")).toMatchObject({
      rollovers: 400,
      endingBalance: 600,
      lifetimeGains: 60,
      lifetimeContributions: 55,
    });
    expect(await row(2032, "401k/IRA")).toMatchObject({ endingBalance: 1000 });
    expect(await row(2032, "Portfolio")).toMatchObject({ endingBalance: 1600 });
    expect(await row(2032, "Retirement")).toMatchObject({
      endingBalance: 1000,
    });
  });

  it("typed money gives way to an account that joins its category, and earlier money stays", async () => {
    seedHistory(t.db, {
      year: 2032,
      category: "401k/IRA",
      endingBalance: "7000",
      yearlyGainLoss: "70",
      lifetimeGains: "900",
    });
    acctRow(2032, brokerage, {
      beginningBalance: "100",
      yearlyGainLoss: "5",
      endingBalance: "105",
      parentCategory: "Portfolio",
    });
    expect(await row(2032, "Portfolio")).toMatchObject({ endingBalance: 7105 });
    await t.caller.performance.performanceAccounts.update({
      id: brokerage,
      institution: "Inst",
      accountType: "ira",
      ownershipType: "individual",
      parentCategory: "Retirement",
    });
    expect(await row(2032, "401k/IRA")).toMatchObject({
      endingBalance: 105,
      lifetimeGains: 905,
    });
    expect(await row(2032, "Portfolio")).toMatchObject({ endingBalance: 105 });
  });
});

describe("an account changing type in an open year leaves its old category", () => {
  let hsa: number;

  beforeEach(async () => {
    hsa = seedPerformanceAccount(t.db, {
      accountType: "hsa",
      accountLabel: "H",
    });
    seedClosedYears(t.db, 2031);
    seedHistory(t.db, {
      year: 2031,
      category: "HSA",
      endingBalance: "15000",
      lifetimeGains: "500",
      lifetimeContributions: "4000",
    });
    const id = acctRow(2032, hsa, {
      beginningBalance: "15000",
      endingBalance: "15000",
    });
    acctRow(2032, brokerage, {
      beginningBalance: "1000",
      endingBalance: "1000",
      parentCategory: "Portfolio",
    });
    await t.caller.performance.batchUpdateAccounts({
      accounts: [
        {
          id,
          ...flows,
          totalContributions: "3000",
          endingBalance: "20000",
          yearlyGainLoss: "2000",
        },
      ],
    });
    expect(await row(2032, "HSA")).toMatchObject({ endingBalance: 20000 });
    await t.caller.performance.performanceAccounts.update({
      id: hsa,
      institution: "Inst",
      accountType: "brokerage",
      ownershipType: "individual",
      parentCategory: "Portfolio",
    });
  });

  it("its old category has no row that year; Portfolio counts the money once and keeps the earlier lifetime", async () => {
    expect(await row(2032, "HSA")).toBeUndefined();
    expect(await row(2032, "Brokerage")).toMatchObject({
      endingBalance: 21000,
    });
    expect(await row(2032, "Portfolio")).toMatchObject({
      endingBalance: 21000,
      totalContributions: 3000,
      lifetimeGains: 2500,
      lifetimeContributions: 7000,
    });
  });

  it("the summary flags money typed into a category no account counts", async () => {
    seedHistory(t.db, {
      year: 2032,
      category: "401k/IRA",
      endingBalance: "7000",
    });
    const { annualRows } = await t.caller.performance.computeSummary();
    const flagged = annualRows
      .filter((r) => r.uncountedByAccounts)
      .map((r) => `${r.year} ${r.category}`);
    expect(flagged).toEqual(["2032 401k/IRA"]);
  });

  it("finalizing keeps the money counted once", async () => {
    await t.caller.performance.finalizeYear({ year: 2032 });
    expect(await row(2032, "HSA")).toBeUndefined();
    expect(await row(2032, "Portfolio")).toMatchObject({
      endingBalance: 21000,
      totalContributions: 3000,
      isFinalized: true,
    });
  });
});

describe("snapshots set ending balances only when they're the year's latest", () => {
  const sync = (date: string, amount: string) =>
    t.rawDb.transaction((tx) =>
      refreshSnapshotYearDerivatives(
        tx,
        date,
        [{ performanceAccountId: brokerage, amount }],
        date,
      ),
    );

  it("a back-dated snapshot leaves the year's ending alone", async () => {
    acctRow(2032, brokerage, { endingBalance: "700" });
    seedSnapshot(t.db, "2032-06-01", [
      { performanceAccountId: brokerage, amount: "700" },
    ]);
    seedSnapshot(t.db, "2032-03-01", [
      { performanceAccountId: brokerage, amount: "500" },
    ]);
    expect(await sync("2032-03-01", "500")).toBe("earlier-snapshot");
    expect(
      t.db
        .select()
        .from(schema.accountPerformance)
        .where(eq(schema.accountPerformance.year, 2032))
        .get()!.endingBalance,
    ).toBe("700");
  });

  it("a later year's snapshot doesn't make an earlier one stale", async () => {
    acctRow(2032, brokerage, { endingBalance: "700" });
    seedSnapshot(t.db, "2033-01-05", [
      { performanceAccountId: brokerage, amount: "900" },
    ]);
    seedSnapshot(t.db, "2032-12-31", [
      { performanceAccountId: brokerage, amount: "800" },
    ]);
    expect(await sync("2032-12-31", "800")).toBe("synced");
  });

  it("a closed year is left alone", async () => {
    acctRow(2030, brokerage, { endingBalance: "700" });
    seedClosedYears(t.db, 2030);
    seedSnapshot(t.db, "2030-12-31", [
      { performanceAccountId: brokerage, amount: "800" },
    ]);
    expect(await sync("2030-12-31", "800")).toBe("year-finalized");
    expect(await row(2030, "Portfolio")).toMatchObject({ endingBalance: 700 });
  });
});

describe("computeSummary carries each row's checks", () => {
  it("a year that doesn't continue the last, and an ending off its year-end snapshot", async () => {
    acctRow(2031, brokerage, { beginningBalance: "100", endingBalance: "100" });
    const id = acctRow(2032, brokerage, {
      beginningBalance: "175",
      endingBalance: "175",
    });
    seedSnapshot(t.db, "2032-12-31", [
      { performanceAccountId: brokerage, amount: "180" },
    ]);
    const res = await t.caller.performance.computeSummary();
    const checked = res.accountRows.find((r) => r.id === id)!;
    expect(checked.checks.map((c) => [c.kind, c.amount])).toEqual([
      ["chain", 75],
      ["snapshot", -5],
    ]);
  });
});

describe("editing a row: balance, next year, preview", () => {
  let n: number;
  let next: number;

  beforeEach(() => {
    // 2030 closed; 2031 open and began where 2030 ended.
    seedClosedYears(t.db, 2030);
    n = acctRow(2030, brokerage, {
      beginningBalance: "500",
      totalContributions: "300",
      yearlyGainLoss: "200",
      endingBalance: "1000",
    });
    next = acctRow(2031, brokerage, {
      beginningBalance: "1000",
      yearlyGainLoss: "100",
      endingBalance: "1100",
    });
    seedHistory(t.db, {
      year: 2030,
      category: "Brokerage",
      lifetimeGains: "500",
    });
  });

  const acct = (id: number) =>
    t.db
      .select()
      .from(schema.accountPerformance)
      .where(eq(schema.accountPerformance.id, id))
      .get()!;

  it("a balanced row's gain follows its ending; a row with a deliberate gap keeps its gain", async () => {
    await t.caller.performance.updateAccount({ id: n, endingBalance: "925" });
    expect(acct(n).yearlyGainLoss).toBe("125");

    const gap = acctRow(2032, brokerage, {
      beginningBalance: "0",
      endingBalance: "100",
      yearlyGainLoss: "60",
    });
    await t.caller.performance.updateAccount({ id: gap, endingBalance: "90" });
    expect(acct(gap).yearlyGainLoss).toBe("60");
  });

  it("chained across a closed year: next year begins at the new ending and every later lifetime total ends where it started", async () => {
    expect(await row(2031, "Portfolio")).toMatchObject({ lifetimeGains: 800 });
    const res = await t.caller.performance.updateAccount({
      id: n,
      endingBalance: "925",
      chainNextYear: true,
    });
    expect(res.preview!.chainable).toEqual({ nextYear: 2031, rowId: next });
    expect(acct(next)).toMatchObject({
      beginningBalance: "925",
      yearlyGainLoss: "175",
    });
    expect(await row(2030, "Brokerage")).toMatchObject({ lifetimeGains: 625 });
    expect(await row(2031, "Brokerage")).toMatchObject({ lifetimeGains: 800 });
    expect(await row(2031, "Portfolio")).toMatchObject({ lifetimeGains: 800 });
  });

  it("next year with a deliberate gap: only its beginning moves", async () => {
    t.db
      .update(schema.accountPerformance)
      .set({ yearlyGainLoss: "90" })
      .where(eq(schema.accountPerformance.id, next))
      .run();
    await t.caller.performance.updateAccount({
      id: n,
      endingBalance: "925",
      chainNextYear: true,
    });
    expect(acct(next)).toMatchObject({
      beginningBalance: "925",
      yearlyGainLoss: "90",
    });
  });

  it("next year's accepted difference ends when its new beginning balances it", async () => {
    const unbalanced = { amount: -75, note: "on purpose", on: "2031-12-31" };
    t.db
      .update(schema.accountPerformance)
      .set({ yearlyGainLoss: "175", acceptedChecks: { unbalanced } })
      .where(eq(schema.accountPerformance.id, next))
      .run();
    await t.caller.performance.updateAccount({
      id: n,
      endingBalance: "925",
      chainNextYear: true,
    });
    expect(acct(next)).toMatchObject({
      beginningBalance: "925",
      yearlyGainLoss: "175",
      acceptedChecks: {},
    });
  });

  it("a preview reports every change — the row, next year, totals, checks — and writes nothing", async () => {
    const res = await t.caller.performance.updateAccount({
      id: n,
      endingBalance: "925",
      chainNextYear: true,
      dryRun: true,
    });
    const p = res.preview!;
    expect(p.accounts.find((a) => a.id === n)!.changes).toEqual([
      { field: "endingBalance", from: 1000, to: 925 },
      { field: "yearlyGainLoss", from: 200, to: 125 },
    ]);
    expect(p.accounts.find((a) => a.id === next)!.changes).toEqual([
      { field: "beginningBalance", from: 1000, to: 925 },
      { field: "yearlyGainLoss", from: 100, to: 175 },
    ]);
    expect(
      p.rollups.find((r) => r.year === 2030 && r.category === "Portfolio")!
        .changes,
    ).toContainEqual({ field: "lifetimeGains", from: 700, to: 625 });
    expect(p.checks[n]).toEqual([]);

    expect(acct(n).endingBalance).toBe("1000");
    expect(acct(next).beginningBalance).toBe("1000");
    expect(await row(2030, "Portfolio")).toMatchObject({ lifetimeGains: 700 });
    const stamp = t.db
      .select()
      .from(schema.appSettings)
      .where(eq(schema.appSettings.key, "performance_last_updated"))
      .get();
    expect(stamp).toBeUndefined();
  });
});

describe("what a category's first year carried in stays", () => {
  const gains = async (category: string) =>
    (await row(2024, category))!.lifetimeGains;
  const open2024 = {
    beginningBalance: "1000",
    yearlyGainLoss: "100",
    endingBalance: "1100",
  };

  it("through an account edit, then a finalize with no reviewed figures", async () => {
    const id = acctRow(2024, k401, open2024);
    seedHistory(t.db, {
      year: 2024,
      category: "401k/IRA",
      lifetimeGains: "800",
    });
    await t.caller.performance.updateAccount({
      id,
      yearlyGainLoss: "150",
      endingBalance: "1150",
    });
    // 800 carried in + 150.
    expect(await gains("401k/IRA")).toBe(950);
    await t.caller.performance.finalizeYear({ year: 2024 });
    expect(await gains("401k/IRA")).toBe(950);
  });

  it("through an edit to a year only history holds", async () => {
    seedHistory(t.db, {
      ...open2024,
      year: 2024,
      category: "HSA",
      lifetimeGains: "150",
    });
    await t.caller.performance.updateAnnual({
      id: (await row(2024, "HSA"))!.id,
      yearlyGainLoss: "70",
    });
    expect(await gains("HSA")).toBe(220);
  });
});

describe("a return typed for a year only history holds", () => {
  const typed = {
    year: 2022,
    category: "HSA",
    beginningBalance: "1000",
    yearlyGainLoss: "100",
    endingBalance: "1100",
    annualReturnPct: "0.3",
  };
  const shown = async () => (await row(2022, "HSA"))!.annualReturnPct;
  const edit = async (v: {
    yearlyGainLoss?: string;
    annualReturnPct?: string | null;
  }) =>
    t.caller.performance.updateAnnual({ id: history(2022, "HSA")!.id, ...v });

  beforeEach(() => {
    seedClosedYears(t.db, 2022);
    seedHistory(t.db, typed);
  });

  it("goes back to the formula when the year's money is edited", async () => {
    expect(await shown()).toBe(0.3);
    await edit({ yearlyGainLoss: "150" });
    expect(await shown()).toBeCloseTo(0.15, 10);
  });

  it("stays when the edit sends the same figures", async () => {
    await edit({ yearlyGainLoss: "100" });
    expect(await shown()).toBe(0.3);
  });

  it("sent with the edit, is the one kept", async () => {
    await edit({ yearlyGainLoss: "150", annualReturnPct: "0.2" });
    expect(await shown()).toBe(0.2);
  });

  it("typed away, goes back to the formula", async () => {
    await edit({ annualReturnPct: null });
    expect(await shown()).toBeCloseTo(0.1, 10);
  });
});
