/**
 * An account's year records, from a snapshot save to a closed year. Made-up households, typed in
 * through the app's own save procedures only; every expected figure is worked by hand.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminSession } from "./setup";
import { createTestCaller } from "./setup-app";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 0, 5, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

const on = (year: number, month: number, day: number) =>
  vi.setSystemTime(new Date(year, month - 1, day, 12));

/** Saves balances by account id. A third entry is "+ Add account"'s answer: opened that year. */
type SaveSnapshot = (
  date: string,
  balances: readonly (readonly [number, string, boolean?])[],
) => Promise<number>;

/** One person's household; `open` adds a 401(k). */
async function household(
  run: (
    h: Ctx["caller"],
    open: (institution: string, label?: string) => Promise<number>,
    snapshot: SaveSnapshot,
  ) => Promise<void>,
) {
  const ctx = await createTestCaller(adminSession);
  const { caller } = ctx;
  try {
    const person = await caller.people.create({
      name: "Alex",
      dateOfBirth: "1985-04-01",
      isPrimaryUser: true,
    });
    const names = new Map<number, string>();
    const open = async (institution: string, label?: string) => {
      const account = await caller.performance.performanceAccounts.create({
        institution,
        accountType: "401k",
        label,
        ownerPersonId: person!.id,
        ownershipType: "individual",
        parentCategory: "Retirement",
      });
      names.set(account!.id, institution);
      return account!.id;
    };
    const snapshot: SaveSnapshot = async (snapshotDate, balances) => {
      const saved = await caller.netWorth.portfolioSnapshots.create({
        snapshotDate,
        accounts: balances.map(([performanceAccountId, amount, opened]) => ({
          institution: names.get(performanceAccountId)!,
          accountType: "401k" as const,
          taxType: "preTax" as const,
          parentCategory: "Retirement" as const,
          ownerPersonId: person!.id,
          performanceAccountId,
          amount,
          openedThatYear: opened,
        })),
      });
      return saved.id;
    };
    await run(caller, open, snapshot);
  } finally {
    ctx.cleanup();
  }
}

/** An account's year on the Performance page: [beginning, money in, gain, ending]. */
async function yearOf(h: Ctx["caller"], account: number, year: number) {
  const { accountRows } = await h.performance.computeSummary();
  const row = accountRows.find(
    (r) => r.performanceAccountId === account && r.year === year,
  );
  return row
    ? [
        row.beginningBalance,
        row.totalContributions,
        row.yearlyGainLoss,
        row.endingBalance,
      ]
    : null;
}

/** Portfolio's year: [beginning, money in, gain, ending]. */
async function portfolioOf(h: Ctx["caller"], year: number) {
  const { annualRows } = await h.performance.computeSummary();
  const row = annualRows.find(
    (r) => r.category === "Portfolio" && r.year === year,
  );
  return row
    ? [
        row.beginningBalance,
        row.totalContributions,
        row.yearlyGainLoss,
        row.endingBalance,
      ]
    : null;
}

/** Update Performance's save: money in, the ending as it stands and the gain they give. */
async function typeMoneyIn(
  h: Ctx["caller"],
  year: number,
  moneyIn: readonly (readonly [number, number])[],
) {
  const { accountRows } = await h.performance.computeSummary();
  await h.performance.batchUpdateAccounts({
    accounts: moneyIn.map(([account, amount]) => {
      const row = accountRows.find(
        (r) => r.performanceAccountId === account && r.year === year,
      )!;
      return {
        id: row.id,
        totalContributions: String(amount),
        employerContributions: "0",
        distributions: "0",
        rollovers: "0",
        fees: "0",
        endingBalance: String(row.endingBalance),
        yearlyGainLoss: String(
          row.endingBalance - row.beginningBalance - amount,
        ),
      };
    }),
  });
}

describe("a new install", () => {
  it("starts Performance from its first snapshots, and a 401(k) opened later joins it", () =>
    household(async (h, open, snapshot) => {
      const first = await open("Example Funds");
      expect((await h.performance.computeSummary()).currentYear).toBeNull();
      await snapshot("2025-12-31", [[first, "50000"]]);
      expect((await h.performance.computeSummary()).currentYear).toBe(2025);
      expect(await yearOf(h, first, 2025)).toEqual([50000, 0, 0, 50000]);
      await h.performance.finalizeYear({ year: 2025 });
      expect(await portfolioOf(h, 2025)).toEqual([50000, 0, 0, 50000]);
      expect((await h.performance.computeSummary()).currentYear).toBe(2026);

      on(2026, 6, 30);
      await snapshot("2026-06-30", [[first, "56000"]]);
      on(2026, 12, 31);
      const later = await open("Sample Trust");
      await snapshot("2026-12-31", [
        [first, "60000"],
        [later, "9800"],
      ]);
      expect(await yearOf(h, first, 2026)).toEqual([50000, 0, 0, 60000]);
      expect(await yearOf(h, later, 2026)).toEqual([0, 0, 0, 9800]);

      await typeMoneyIn(h, 2026, [
        [first, 6000],
        [later, 9000],
      ]);
      // 60,000 - 50,000 - 6,000 and 9,800 - 0 - 9,000.
      expect(await yearOf(h, first, 2026)).toEqual([50000, 6000, 4000, 60000]);
      expect(await yearOf(h, later, 2026)).toEqual([0, 9000, 800, 9800]);
      expect(await portfolioOf(h, 2026)).toEqual([50000, 15000, 4800, 69800]);
      const { accountRows, annualRows } = await h.performance.computeSummary();
      const returnOf = (id: number) =>
        accountRows.find(
          (r) => r.year === 2026 && r.performanceAccountId === id,
        )?.annualReturnPct;
      // Gain over the beginning plus half the money in.
      expect(returnOf(first)).toBeCloseTo(4000 / 53000, 5);
      expect(returnOf(later)).toBeCloseTo(800 / 4500, 5);
      expect(
        annualRows.find((r) => r.year === 2026 && r.category === "Portfolio")
          ?.annualReturnPct,
      ).toBeCloseTo(4800 / 57500, 5);

      on(2027, 1, 5);
      await h.performance.finalizeYear({ year: 2026 });
      expect(await portfolioOf(h, 2026)).toEqual([50000, 15000, 4800, 69800]);
      expect(await yearOf(h, first, 2027)).toEqual([60000, 0, 0, 60000]);
      expect(await yearOf(h, later, 2027)).toEqual([9800, 0, 0, 9800]);
      expect((await h.performance.computeSummary()).currentYear).toBe(2027);
    }));

  it("leaves money in and gains missing beside other years until something is typed", () =>
    household(async (h, open, snapshot) => {
      const first = await open("Example Funds");
      await snapshot("2025-12-31", [[first, "49000"]]);
      await snapshot("2026-01-02", [[first, "50000"]]);
      const live = async () =>
        (await h.netWorth.computeDetailedHistory()).years.find(
          (r) => r.isCurrent,
        );
      expect(await live()).toMatchObject({
        perfContributions: null,
        perfGainLoss: null,
      });
      const compared = async (name: string) =>
        (
          await h.projection.readings.getYearCompare({
            yearA: 2025,
            yearB: 2026,
          })
        ).sections?.investments.rows.find((r) => r.name === name);
      const benchmarked = async () =>
        (await h.investments.computeComparison({})).years.map((y) => y.year);
      expect(await compared("moneyIn")).toMatchObject({
        earlier: null,
        later: null,
      });
      expect(await compared("end")).toMatchObject({ later: 50000 });
      expect(await benchmarked()).toEqual([]);
      /** Performance's rows of a year: [is nothing typed, return], the category rows and the account. */
      const onPage = async (year: number) => {
        const { annualRows, accountRows } =
          await h.performance.computeSummary();
        const missing = annualRows
          .filter((r) => r.year === year)
          .map((r) => [r.nothingTyped, r.annualReturnPct === null]);
        const account = accountRows.find((r) => r.year === year)!;
        return { missing, accountReturn: account.annualReturnPct };
      };
      const lifetime = async () =>
        (await h.performance.computeSummary()).lifetimeTotals;
      const chatYear = async (year: number) =>
        (await h.projection.readings.getPerformance({})).years.find(
          (y) => y.year === year,
        );
      const untyped = {
        missing: [
          [true, true],
          [true, true],
          [true, true],
        ],
        accountReturn: null,
      };
      expect(await onPage(2025)).toEqual(untyped);
      expect(await onPage(2026)).toEqual(untyped);
      expect(await lifetime()).toEqual({
        gains: null,
        contributions: null,
        match: null,
        fees: null,
        distributions: null,
        endingBalance: 50000,
      });
      expect(await chatYear(2026)).toMatchObject({
        flows: null,
        annualReturnPct: null,
        endingBalance: 50000,
      });
      // A typed $0 stays $0: it says the rise is all gain, 50,000 - 49,000.
      const { accountRows } = await h.performance.computeSummary();
      await h.performance.updateAccount({
        id: accountRows.find((r) => r.year === 2026)!.id,
        totalContributions: "0",
      });
      expect((await chatYear(2026))?.flows).toMatchObject({
        totalContributions: 0,
        yearlyGainLoss: 1000,
      });
      await typeMoneyIn(h, 2026, [[first, 100]]);
      expect(await onPage(2025)).toEqual(untyped);
      const typed = await onPage(2026);
      expect(typed.missing).toEqual([
        [false, false],
        [false, false],
        [false, false],
      ]);
      // 900 / (49,000 + 100 / 2).
      expect(typed.accountReturn).toBeCloseTo(900 / 49_050, 6);
      // The $0 match and fees are real once the year is typed into.
      expect(await lifetime()).toMatchObject({
        gains: 900,
        contributions: 100,
        match: 0,
        fees: 0,
      });
      expect((await chatYear(2026))?.flows).toMatchObject({
        totalContributions: 100,
        fees: 0,
      });
      // 50,000 - 49,000 - 100.
      expect(await live()).toMatchObject({
        perfContributions: 100,
        perfGainLoss: 900,
      });
      // 2025 is still untouched.
      expect(await compared("moneyIn")).toMatchObject({
        earlier: null,
        later: 100,
      });
      expect(await benchmarked()).toEqual([2026]);
    }));

  it("doesn't reach back past last year", () =>
    household(async (h, open, snapshot) => {
      const first = await open("Example Funds");
      await snapshot("2023-12-31", [[first, "40000"]]);
      expect(await yearOf(h, first, 2023)).toBeNull();
      await snapshot("2025-12-31", [[first, "50000"]]);
      expect(await yearOf(h, first, 2023)).toBeNull();
      // 2025 began at the last balance before it.
      expect(await yearOf(h, first, 2025)).toEqual([40000, 0, 0, 50000]);
    }));

  it("begins its first year at each account's first balance, and follows corrections until something is typed", () =>
    household(async (h, open, snapshot) => {
      const first = await open("Example Funds");
      await snapshot("2026-01-03", [[first, "1000000"]]);
      const latest = await h.netWorth.portfolioSnapshots.getLatest();
      await h.netWorth.portfolioSnapshots.updateAccount({
        id: latest!.accounts[0]!.id,
        amount: "100000",
      });
      expect(await yearOf(h, first, 2026)).toEqual([100000, 0, 0, 100000]);
      // An older statement, then an account that was there all along.
      await snapshot("2026-01-02", [[first, "98000"]]);
      expect(await yearOf(h, first, 2026)).toEqual([98000, 0, 0, 100000]);
      const second = await open("Sample Trust");
      await snapshot("2026-01-05", [
        [first, "101000"],
        [second, "200000"],
      ]);
      expect(await yearOf(h, second, 2026)).toEqual([200000, 0, 0, 200000]);

      const { accountRows } = await h.performance.computeSummary();
      await h.performance.updateAccount({
        id: accountRows.find((r) => r.performanceAccountId === first)!.id,
        beginningBalance: "97500",
      });
      await snapshot("2026-01-01", [[first, "90000"]]);
      // 101,000 - 97,500: the typed beginning stays.
      expect(await yearOf(h, first, 2026)).toEqual([97500, 0, 3500, 101000]);
    }));

  it("takes the year's beginning from a snapshot typed in later, and a mistyped year goes with its snapshot", () =>
    household(async (h, open, snapshot) => {
      const first = await open("Example Funds");
      await snapshot("2026-01-02", [[first, "51000"]]);
      expect(await yearOf(h, first, 2026)).toEqual([51000, 0, 0, 51000]);
      const mistyped = await snapshot("2025-12-31", [[first, "50000"]]);
      expect(await yearOf(h, first, 2026)).toEqual([50000, 0, 0, 51000]);
      expect((await h.performance.computeSummary()).currentYear).toBe(2025);
      await h.netWorth.portfolioSnapshots.delete({ id: mistyped });
      expect(await yearOf(h, first, 2025)).toBeNull();
      expect(await portfolioOf(h, 2025)).toBeNull();
      expect((await h.performance.computeSummary()).currentYear).toBe(2026);
    }));
});

describe("an account added during a year, with an earlier year's snapshot without it", () => {
  /** 2025 closed on Example Funds' $100,000, then Sample Trust added on March 1. */
  const recorded = (
    balance: string,
    opened: boolean | undefined,
    run: (
      h: Ctx["caller"],
      first: number,
      added: number,
      snapshot: SaveSnapshot,
    ) => Promise<void>,
  ) =>
    household(async (h, open, snapshot) => {
      on(2026, 1, 5);
      const first = await open("Example Funds");
      await snapshot("2025-12-31", [[first, "100000"]]);
      await h.performance.finalizeYear({ year: 2025 });
      on(2026, 3, 1);
      const added = await open("Sample Trust");
      await snapshot("2026-03-01", [
        [first, "101000"],
        [added, balance, opened],
      ]);
      await run(h, first, added, snapshot);
    });
  const firstBalance = async (h: Ctx["caller"], account: number) =>
    (await h.performance.computeSummary()).accountRows.find(
      (r) => r.performanceAccountId === account && r.year === 2026,
    )?.firstBalance;

  it("had before: it is no gain, and only later growth counts", () =>
    recorded("40000", false, async (h, first, added, snapshot) => {
      expect(await yearOf(h, added, 2026)).toEqual([40000, 0, 0, 40000]);
      expect(await firstBalance(h, added)).toEqual({
        balance: 40000,
        on: "2026-03-01",
      });
      expect(await firstBalance(h, first)).toBeNull();
      await typeMoneyIn(h, 2026, [
        [first, 0],
        [added, 0],
      ]);
      expect(await yearOf(h, added, 2026)).toEqual([40000, 0, 0, 40000]);
      expect(await portfolioOf(h, 2026)).toEqual([140000, 0, 1000, 141000]);
      on(2026, 12, 31);
      await snapshot("2026-12-31", [
        [first, "106000"],
        [added, "52000"],
      ]);
      await typeMoneyIn(h, 2026, [
        [first, 0],
        [added, 9000],
      ]);
      // 52,000 - 40,000 - 9,000.
      expect(await yearOf(h, added, 2026)).toEqual([40000, 9000, 3000, 52000]);
      // The closed year didn't move.
      expect(await portfolioOf(h, 2025)).toEqual([100000, 0, 0, 100000]);
      expect(await yearOf(h, added, 2025)).toBeNull();
    }));

  it("opened that year, or nobody was asked: it starts at $0 and the money paid in is no loss", async () => {
    for (const opened of [true, undefined])
      await recorded("5000", opened, async (h, _first, added) => {
        await typeMoneyIn(h, 2026, [[added, 5000]]);
        expect(await yearOf(h, added, 2026)).toEqual([0, 5000, 0, 5000]);
      });
  });

  it("keeps the answer through later and back-dated snapshots and the year's close", async () => {
    for (const [opened, firstSeen, start] of [
      [false, 40000, 39000],
      [true, 0, 0],
    ] as const)
      await recorded("40000", opened, async (h, first, added, snapshot) => {
        const save = (date: string, balance: string) =>
          snapshot(date, [
            [first, "101000"],
            [added, balance],
          ]);
        await save("2026-04-01", "41000");
        expect(await yearOf(h, added, 2026)).toEqual([firstSeen, 0, 0, 41000]);
        await save("2026-02-01", "39000");
        expect(await yearOf(h, added, 2026)).toEqual([start, 0, 0, 41000]);
        on(2027, 1, 5);
        await h.performance.finalizeYear({ year: 2026 });
        expect(await yearOf(h, added, 2026)).toEqual([start, 0, 0, 41000]);
      });
  });

  it("a new install's first year keeps it too, and its first snapshot starts at its balances", () =>
    household(async (h, open, snapshot) => {
      const first = await open("Example Funds");
      await snapshot("2026-01-05", [[first, "50000"]]);
      on(2026, 6, 1);
      const later = await open("Sample Trust");
      await snapshot("2026-06-01", [
        [first, "51000"],
        [later, "5000", true],
      ]);
      await snapshot("2026-06-02", [
        [first, "51000"],
        [later, "5100"],
      ]);
      expect(await yearOf(h, first, 2026)).toEqual([50000, 0, 0, 51000]);
      expect(await yearOf(h, later, 2026)).toEqual([0, 0, 0, 5100]);
      // Only the account added since can start elsewhere.
      expect(await firstBalance(h, first)).toBeNull();
      expect(await firstBalance(h, later)).toEqual({
        balance: 5000,
        on: "2026-06-01",
      });
    }));

  it("a snapshot of the year before that doesn't list an account leaves its beginning", () =>
    household(async (h, open, snapshot) => {
      const first = await open("Example Funds");
      const other = await open("Sample Trust");
      await snapshot("2026-01-05", [
        [first, "50000"],
        [other, "20000"],
      ]);
      await snapshot("2025-12-31", [[first, "49000"]]);
      expect((await yearOf(h, first, 2026))?.[0]).toBe(49000);
      expect((await yearOf(h, other, 2026))?.[0]).toBe(20000);
    }));

  it("is asked about only where the answer matters", () =>
    household(async (h, open, snapshot) => {
      const { getYearStartQuestion } = h.netWorth.portfolioSnapshots;
      const asked = (date: string) => getYearStartQuestion({ date });
      // A new install's first snapshot already starts at its balances.
      expect(await asked("2026-01-05")).toBeNull();
      const first = await open("Example Funds");
      await snapshot("2025-12-31", [[first, "100000"]]);
      on(2026, 3, 1);
      expect(await asked("2026-03-01")).toEqual({
        year: 2026,
        settled: [first],
      });
      await snapshot("2026-03-01", [[first, "100000"]]);
      // A later snapshot ends the year, so one before it makes no record.
      expect(await asked("2026-02-01")).toBeNull();
      expect(await asked("2027-01-01")).toBeNull();
      await h.performance.finalizeYear({ year: 2025 });
      expect(await asked("2025-12-31")).toBeNull();
    }));

  it("had before: it follows a back-dated snapshot, an earlier day in the year, then the year before", () =>
    household(async (h, open, snapshot) => {
      const first = await open("Example Funds");
      await snapshot("2025-11-30", [[first, "100000"]]);
      on(2026, 3, 1);
      const added = await open("Sample Trust");
      const both = (balance: string, opened?: boolean) =>
        [
          [first, "100000"],
          [added, balance, opened],
        ] as const;
      await snapshot("2026-03-01", both("40000", false));
      await snapshot("2026-02-01", both("39000"));
      expect(await yearOf(h, added, 2026)).toEqual([39000, 0, 0, 40000]);
      await snapshot("2025-12-31", both("38000"));
      expect(await yearOf(h, added, 2025)).toEqual([38000, 0, 0, 38000]);
      expect(await yearOf(h, added, 2026)).toEqual([38000, 0, 0, 40000]);
      // 2025 now says what it held.
      expect(await firstBalance(h, added)).toBeNull();
    }));

  it("a new part of an account last year lists still starts at last year's ending", () =>
    household(async (h, open, snapshot) => {
      const account = await open("Example Funds");
      await snapshot("2025-12-31", [[account, "100000"]]);
      await snapshot("2026-01-05", [
        [account, "100000"],
        [account, "20000"],
      ]);
      expect(await yearOf(h, account, 2026)).toEqual([100000, 0, 0, 120000]);
    }));
});

describe("an install with closed years", () => {
  it("closes a later year with the account opened in it, and leaves the closed one alone", () =>
    household(async (h, open, snapshot) => {
      on(2025, 1, 5);
      const a = await open("Example Funds");
      const b = await open("Sample Trust");
      await snapshot("2024-12-31", [
        [a, "500000"],
        [b, "300000"],
      ]);
      await h.performance.finalizeYear({ year: 2024 });
      on(2026, 1, 5);
      const c = await open("Placeholder Savings");
      await snapshot("2025-12-31", [
        [a, "500000"],
        [b, "300000"],
        [c, "9800"],
      ]);
      await h.performance.finalizeYear({ year: 2025 });
      expect((await portfolioOf(h, 2024))?.[3]).toBe(800000);
      expect((await portfolioOf(h, 2025))?.[3]).toBe(809800);
      on(2026, 3, 1);
      await snapshot("2026-03-01", [
        [a, "510000"],
        [b, "305000"],
        [c, "14000"],
      ]);
      expect(await yearOf(h, c, 2026)).toEqual([9800, 0, 0, 14000]);
      expect(await portfolioOf(h, 2026)).toEqual([809800, 0, 0, 829000]);
    }));

  it("never fills a year that closed without an account; its open year begins at the snapshot", () =>
    household(async (h, open, snapshot) => {
      const a = await open("Example Funds");
      await snapshot("2025-12-30", [[a, "800000"]]);
      await h.performance.finalizeYear({ year: 2025 });
      const late = await open("Placeholder Savings");
      await snapshot("2025-12-31", [
        [a, "800000"],
        [late, "9800"],
      ]);
      on(2026, 3, 1);
      await snapshot("2026-03-01", [
        [a, "815000"],
        [late, "14000"],
      ]);
      expect(await yearOf(h, late, 2025)).toBeNull();
      expect(await portfolioOf(h, 2025)).toEqual([800000, 0, 0, 800000]);
      expect(await yearOf(h, late, 2026)).toEqual([9800, 0, 0, 14000]);
      expect(await portfolioOf(h, 2026)).toEqual([809800, 0, 0, 829000]);
    }));

  it("begins January's records at the ending typed before the close, and a typed gain follows", () =>
    household(async (h, open, snapshot) => {
      const a = await open("Example Funds");
      await snapshot("2025-12-31", [[a, "50000"]]);
      await snapshot("2026-01-05", [[a, "50500"]]);
      expect(await yearOf(h, a, 2026)).toEqual([50000, 0, 0, 50500]);
      await typeMoneyIn(h, 2026, [[a, 200]]);
      expect(await yearOf(h, a, 2026)).toEqual([50000, 200, 300, 50500]);
      const { accountRows } = await h.performance.computeSummary();
      await h.performance.updateAccount({
        id: accountRows.find((r) => r.year === 2025)!.id,
        endingBalance: "50100",
      });
      await h.performance.finalizeYear({ year: 2025 });
      // 50,500 - 50,100 - 200.
      expect(await yearOf(h, a, 2026)).toEqual([50100, 200, 200, 50500]);
    }));
});

describe("which accounts get a record", () => {
  it("not a closed one", () =>
    household(async (h, open, snapshot) => {
      const a = await open("Example Funds");
      const closed = await open("Sample Trust");
      await h.performance.performanceAccounts.update({
        id: closed,
        institution: "Sample Trust",
        accountType: "401k",
        ownerPersonId: (await h.people.list())[0]!.id,
        ownershipType: "individual",
        parentCategory: "Retirement",
        isActive: false,
      });
      await snapshot("2026-01-02", [
        [a, "50000"],
        [closed, "0"],
      ]);
      expect(await yearOf(h, a, 2026)).toEqual([50000, 0, 0, 50000]);
      expect(await yearOf(h, closed, 2026)).toBeNull();
    }));

  it("both of two accounts with one name", () =>
    household(async (h, open, snapshot) => {
      const a = await open("Example Funds");
      const b = await open("Example Funds");
      await snapshot("2026-01-02", [
        [a, "50000"],
        [b, "7000"],
      ]);
      expect((await yearOf(h, a, 2026))?.[3]).toBe(50000);
      expect((await yearOf(h, b, 2026))?.[3]).toBe(7000);
      expect((await portfolioOf(h, 2026))?.[3]).toBe(57000);
    }));

  it("and an account can still be deleted until its record is typed into", () =>
    household(async (h, open, snapshot) => {
      const a = await open("Example Funds");
      const b = await open("Sample Trust");
      await snapshot("2026-01-02", [
        [a, "50000"],
        [b, "7000"],
      ]);
      await h.performance.performanceAccounts.delete({ id: b });
      expect(await yearOf(h, b, 2026)).toBeNull();
      expect((await portfolioOf(h, 2026))?.[3]).toBe(50000);
      await typeMoneyIn(h, 2026, [[a, 100]]);
      await expect(
        h.performance.performanceAccounts.delete({ id: a }),
      ).rejects.toThrow(/Deactivate it instead/);
      expect(await yearOf(h, a, 2026)).toEqual([50000, 100, -100, 50000]);
    }));
});
