/** Per-row fill suggestions. Invented figures only. */
import { describe, it, expect } from "vitest";
import {
  gapAfter,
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

describe("suggestPerformanceRow's ending balance", () => {
  const on = (today: string, feedFor = 1) => {
    const s = suggestPerformanceRow(
      {
        id: 5,
        performanceAccountId: 1,
        ownerPersonId: null,
        totalContributions: 0,
        employerContributions: 0,
        distributions: 0,
        fees: 0,
        rollovers: 0,
      },
      {
        year: 2026,
        stamped: null,
        rowsOnAccount: 1,
        feeds: [
          {
            id: 10,
            performanceAccountId: feedFor,
            subKey: null,
            ownerPersonId: null,
            balance: 12345,
          },
        ],
        subs: [],
        lastTransactionDay: new Map([[10, "2026-12-20"]]),
        accountMix: null,
        ledger: { baselines: {}, counted: {} },
        flows: [row({ amount: 300 })],
        coverageStart: null,
        today,
      },
    );
    return {
      ending: s.suggested.endingBalance,
      tooLate: s.balanceTooLate,
      contributed: s.suggested.employeeContrib,
    };
  };

  it("is the feed's balance through Dec 31 of its year", () => {
    const filled = { ending: 12345, tooLate: false, contributed: 300 };
    expect(on("2026-07-01")).toEqual(filled);
    expect(on("2026-12-31")).toEqual(filled);
  });

  it("is none once the year is over, while the year's money still fills", () => {
    expect(on("2027-01-01")).toEqual({
      ending: null,
      tooLate: true,
      contributed: 300,
    });
  });

  it("doesn't blame the date when no feed gives a balance", () => {
    expect(on("2027-01-01", 2)).toMatchObject({ ending: null, tooLate: false });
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
    today: "2026-05-28",
  };

  it("splits the deposits the balance includes by the paycheck setup", () => {
    expect(snapshotNewMoney(input)).toMatchObject({
      employeePreTax: 200,
      employer: 100,
      estimated: false,
    });
  });

  it("estimates from the paycheck setup for a balance-only feed", () => {
    expect(
      snapshotNewMoney({ ...input, sendsTransactions: false })?.estimated,
    ).toBe(true);
  });

  it("places nothing without a setup or for a stale snapshot", () => {
    expect(snapshotNewMoney({ ...input, mix: undefined })).toBeNull();
    expect(snapshotNewMoney({ ...input, snapshotTooOld: true })).toBeNull();
  });
});
