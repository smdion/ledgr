/**
 * Which stored SimpleFIN accounts a new account may be a re-added copy of,
 * whether it may be counted twice, and which of its transactions are the older
 * account's under new ids. Invented accounts only.
 */
import { describe, it, expect } from "vitest";
import {
  mayCountTwice,
  pairCopiedTransactions,
  readdedCandidates,
} from "@/lib/pure/sync/simplefin-reidentify";

const PLAN = "Example 401(k) Plan (1111)";
const LATEST = new Date("2026-11-07T09:00:00Z");

type Row = Parameters<typeof readdedCandidates>[0][number];

function row(
  over: Partial<Row> & { id: number; externalAccountId: string },
): Row {
  return {
    orgName: "Example Retirement Co",
    accountName: PLAN,
    linkedPerformanceAccountId: null,
    linkedSubKey: null,
    linkedLoanId: null,
    lastSeenAt: LATEST,
    firstHistoryAt: null,
    isIncluded: true,
    lastBalance: 50000,
    ...over,
  };
}

const older = row({
  id: 10,
  externalAccountId: "old-401k",
  linkedPerformanceAccountId: 3,
  lastSeenAt: new Date("2026-11-06T08:49:00Z"),
});
const copy = row({ id: 5040, externalAccountId: "new-401k" });

describe("mayCountTwice", () => {
  const count = (rows: Row[]) => mayCountTwice(readdedCandidates(rows));

  it("counts a new account beside an included older one of the same name", () => {
    expect(readdedCandidates([older, copy])).toEqual([
      {
        copyId: 5040,
        candidates: [
          {
            id: 10,
            accountName: PLAN,
            exactName: true,
            linked: true,
            bothCounted: true,
          },
        ],
      },
    ]);
    expect(count([older, copy])).toBe(1);
  });

  it("counts each new account once", () => {
    const hsa = "Health Savings Account (6456)";
    expect(
      count([
        older,
        copy,
        { ...older, id: 13, externalAccountId: "old-hsa", accountName: hsa },
        { ...copy, id: 5041, externalAccountId: "new-hsa", accountName: hsa },
      ]),
    ).toBe(2);
  });

  it("does not count when the older account is unchecked", () => {
    expect(count([{ ...older, isIncluded: false }, copy])).toBe(0);
  });

  it("does not count a loan or a debt, which the total leaves out", () => {
    const loan = {
      ...older,
      linkedPerformanceAccountId: null,
      linkedLoanId: 7,
      lastBalance: -9000,
    };
    const owed = { ...copy, lastBalance: -8900 };
    expect(readdedCandidates([loan, owed])).toHaveLength(1);
    expect(count([loan, owed])).toBe(0);
    expect(count([{ ...older, linkedPerformanceAccountId: null }, owed])).toBe(
      0,
    );
  });

  it("does not count a differently named account: only the row offers it", () => {
    const renamed = { ...copy, accountName: "Example 401(k) Plan (2222)" };
    expect(readdedCandidates([older, renamed])).toHaveLength(1);
    expect(count([older, renamed])).toBe(0);
  });

  it("does not count while SimpleFIN still reports both", () => {
    expect(count([{ ...older, lastSeenAt: LATEST }, copy])).toBe(0);
  });
});

describe("pairCopiedTransactions", () => {
  const txn = (
    id: number,
    externalId: string,
    over: Record<string, unknown> = {},
  ) => ({
    id,
    externalId,
    posted: "2026-10-15",
    amount: 250,
    description: "Contribution",
    pending: false,
    voided: false,
    ...over,
  });

  it("pairs the copy's rows under new ids with the kept row's, one to one", () => {
    expect(
      pairCopiedTransactions(
        [txn(1, "old-a"), txn(2, "old-b"), txn(3, "old-c", { amount: 99 })],
        [txn(10, "new-a"), txn(11, "new-b"), txn(12, "new-c")],
        "Medical withdrawal",
      ),
    ).toEqual([
      { keptId: 1, copyId: 10, externalId: "new-a" },
      { keptId: 2, copyId: 11, externalId: "new-b" },
    ]);
  });

  it("matches a redacted description, skips voided rows and exact-id clashes", () => {
    expect(
      pairCopiedTransactions(
        [
          txn(1, "old-a", { description: "Medical withdrawal" }),
          txn(2, "old-b", { voided: true }),
          txn(3, "same"),
        ],
        [
          txn(10, "new-a", { description: "Pharmacy" }),
          txn(11, "new-b"),
          txn(12, "same"),
        ],
        "Medical withdrawal",
      ),
    ).toEqual([{ keptId: 1, copyId: 10, externalId: "new-a" }]);
  });

  it("pairs a kept row a day off (stored on its UTC day) after every exact day", () => {
    expect(
      pairCopiedTransactions(
        [txn(1, "old-a", { posted: "2026-10-16" }), txn(2, "old-b")],
        [txn(10, "new-a"), txn(11, "new-b"), txn(12, "new-c")],
        "Medical withdrawal",
      ),
    ).toEqual([
      { keptId: 2, copyId: 10, externalId: "new-a" },
      { keptId: 1, copyId: 11, externalId: "new-b" },
    ]);
  });

  it("never pairs rows two days apart", () => {
    expect(
      pairCopiedTransactions(
        [txn(1, "old-a", { posted: "2026-10-17" })],
        [txn(10, "new-a")],
        "Medical withdrawal",
      ),
    ).toEqual([]);
  });
});
