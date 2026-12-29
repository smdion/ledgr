/** Per-row fill suggestions. Invented figures only. */
import { describe, it, expect } from "vitest";
import {
  gapAfter,
  recordDays,
  recordedMovesSince,
  rowsPerAccount,
  snapshotNewMoney,
  suggestPerformanceRow,
  withoutRecordedMoves,
  type FillRow,
} from "@/lib/pure/investments/fill-suggestions";

const row = (over: Partial<FillRow>): FillRow => ({
  id: 1,
  simplefinAccountId: 10,
  posted: "2026-05-01",
  amount: 100,
  kind: "contribution",
  transfer: null,
  pending: false,
  voided: false,
  uncertain: false,
  recordedMoveFrom: null,
  ...over,
});

const mix = {
  employeePreTax: 6000,
  employeeRoth: 0,
  employeeOther: 0,
  employer: 3000,
  employerRoth: 0,
};

describe("recorded moves", () => {
  it("count for nothing and are reported as left out", () => {
    const rows = [
      row({ recordedMoveFrom: "Alex IRA (Example)", amount: 500 }),
      row({ id: 2 }),
    ];
    expect(withoutRecordedMoves(rows).map((r) => r.kind)).toEqual([
      "other",
      "contribution",
    ]);
    expect(recordedMovesSince(rows, "2026-04-30")).toEqual({
      amount: 500,
      from: "Alex IRA (Example)",
    });
    expect(recordedMovesSince(rows, "2026-05-01")).toBeNull();
  });
});

describe("gapAfter", () => {
  it("names the first day transactions reach when it's after the baseline's next day", () => {
    expect(gapAfter("2026-03-10", "2026-03-01")).toBe("2026-03-10");
    expect(gapAfter("2026-03-02", "2026-03-01")).toBeNull();
    expect(gapAfter(null, "2026-03-01")).toBeNull();
  });
});

describe("rowsPerAccount", () => {
  it("counts rows per tracked account", () => {
    expect(
      rowsPerAccount([
        { performanceAccountId: 1 },
        { performanceAccountId: 1 },
        { performanceAccountId: 2 },
      ]),
    ).toEqual(
      new Map([
        [1, 2],
        [2, 1],
      ]),
    );
  });
});

const stored = {
  id: 5,
  performanceAccountId: 1,
  ownerPersonId: null,
  totalContributions: 0,
  employerContributions: 0,
  distributions: 0,
  fees: 0,
  rollovers: 0,
};
const feedFor = (performanceAccountId: number) => ({
  id: 10,
  performanceAccountId,
  subKey: null,
  ownerPersonId: null,
  balance: 12345,
});
const daysOf = (
  over: Partial<Parameters<typeof recordDays>[1]> = {},
  figuresThrough: string | null = null,
) =>
  recordDays(
    { ...stored, figuresThrough },
    {
      year: 2026,
      rowsOnAccount: 1,
      feeds: [feedFor(1)],
      subs: [],
      flows: [],
      coverage: new Map(),
      ...over,
    },
  );

describe("recordDays", () => {
  const deposits = [
    row({ id: 1, posted: "2026-05-01" }),
    row({ id: 2, posted: "2026-05-15" }),
    row({ id: 3, posted: "2026-05-29", pending: true }),
    row({ id: 4, posted: "2026-06-12", simplefinAccountId: 11 }),
  ];

  it("is known through its feed's latest settled transaction, or its own day when later", () => {
    const known = (figuresThrough: string | null) =>
      daysOf({ flows: deposits }, figuresThrough).known;
    expect(known(null)).toBe("2026-05-15");
    expect(known("2026-05-10")).toBe("2026-05-15");
    expect(known("2026-06-30")).toBe("2026-06-30");
  });

  it("is known through the end of last year with nothing recorded and no feed", () => {
    expect(daysOf({ feeds: [], flows: deposits })).toMatchObject({
      day: "2025-12-31",
      known: "2025-12-31",
      flows: [],
    });
  });

  it("names the days between its own and its feed's first when a feed starts mid-year", () => {
    // Feed 11 is another account's.
    const coverage = new Map([
      [10, "2026-04-20"],
      [11, "2026-01-01"],
    ]);
    const linked = { flows: deposits, coverage };
    expect(daysOf(linked, "2026-03-31")).toMatchObject({
      coveredFrom: "2026-04-20",
      uncoveredTo: "2026-04-19",
    });
    expect(daysOf(linked, "2026-04-30").uncoveredTo).toBeNull();
    // Nothing sent since: the plan after its own day covers them already.
    expect(
      daysOf({ ...linked, flows: [] }, "2026-03-31").uncoveredTo,
    ).toBeNull();
  });
});

describe("suggestPerformanceRow without a feed", () => {
  const planned = {
    contributions: 100,
    employerMatch: 20,
    through: "2026-05-20",
  };
  const suggest = (over: Partial<Parameters<typeof daysOf>[0]>) =>
    suggestPerformanceRow(
      { ...stored, totalContributions: 900, employerContributions: 150 },
      {
        ...daysOf(over, "2026-05-01"),
        accountMix: null,
        planned,
        counted: {},
        lastTransactionDay: new Map([[10, "2026-05-15"]]),
        yearOver: false,
      },
    );

  it("adds the plan since its day, and runs through the plan's day once saved", () => {
    expect(suggest({ feeds: [] })).toMatchObject({
      since: "2026-05-01",
      estimate: { employee: 100, employer: 20, through: "2026-05-20" },
      suggested: { employeeContrib: 850, employerContributions: 170 },
      filledThrough: "2026-05-20",
    });
  });

  it("adds a feed's deposits and not the plan, and keeps its day", () => {
    const flows = [row({ posted: "2026-05-15", amount: 300 })];
    expect(suggest({ flows })).toMatchObject({
      estimate: null,
      suggested: { employeeContrib: 1050, employerContributions: 150 },
      filledThrough: "2026-05-01",
    });
  });
});

describe("suggestPerformanceRow's ending balance", () => {
  const on = (yearOver: boolean, account = 1) => {
    const s = suggestPerformanceRow(stored, {
      ...daysOf({ feeds: [feedFor(account)], flows: [row({ amount: 300 })] }),
      accountMix: null,
      planned: null,
      counted: {},
      lastTransactionDay: new Map([[10, "2026-12-20"]]),
      yearOver,
    });
    return {
      ending: s.suggested.endingBalance,
      tooLate: s.balanceTooLate,
      contributed: s.suggested.employeeContrib,
    };
  };

  it("is the feed's balance in its own year", () => {
    expect(on(false)).toEqual({
      ending: 12345,
      tooLate: false,
      contributed: 300,
    });
  });

  it("is none once the year is over, while the year's money still fills", () => {
    expect(on(true)).toEqual({
      ending: null,
      tooLate: true,
      contributed: 300,
    });
  });

  it("doesn't blame the date when no feed gives a balance", () => {
    expect(on(true, 2)).toMatchObject({ ending: null, tooLate: false });
  });
});

describe("snapshotNewMoney", () => {
  const input = {
    mix,
    snapshotDate: "2026-05-01",
    snapshotTooOld: false,
    feeds: [{ id: 10, balanceDay: "2026-05-20" }],
    sendsTransactions: true,
    contributions: [
      row({ posted: "2026-05-10", amount: 300 }),
      row({ posted: "2026-05-25", amount: 999 }), // after the balance date
    ],
    // $150 a day of plan stands in for the paycheck setup.
    plannedThrough: (day: string) => ({
      contributions: 100 * Number(day.slice(8)),
      employerMatch: 50 * Number(day.slice(8)),
    }),
    today: "2026-05-28",
  };

  it("splits the deposits the balance includes by the paycheck setup", () => {
    expect(snapshotNewMoney(input)).toMatchObject({
      employeePreTax: 200,
      employer: 100,
      estimated: false,
    });
  });

  it("is the plan through the balance's day for a balance-only feed", () => {
    expect(
      snapshotNewMoney({ ...input, sendsTransactions: false }),
    ).toMatchObject({ employeePreTax: 2000, employer: 1000, estimated: true });
  });

  it("places nothing without a setup or for a stale snapshot", () => {
    expect(snapshotNewMoney({ ...input, mix: undefined })).toBeNull();
    expect(snapshotNewMoney({ ...input, snapshotTooOld: true })).toBeNull();
  });
});
