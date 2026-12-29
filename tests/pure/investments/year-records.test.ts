/** Which years are open, the year Performance is on, and what a year record holds
 *  (lib/pure/investments/year-records.ts), on invented accounts. */
import { describe, expect, it } from "vitest";
import {
  beginningMovedTo,
  currentRecordYear,
  firstBalanceOf,
  firstOpenYear,
  followedBeginning,
  isTypedInto,
  newBeginning,
  newYearRecord,
  untypedYears,
  yearRecordLabel,
} from "@/lib/pure/investments/year-records";

const closed = (year: number) => ({ year, isFinalized: true });
const open = (year: number) => ({ year, isFinalized: false });

describe("a year's first balance", () => {
  const record = { performanceAccountId: 7, year: 2026 };
  const starts = new Map([
    [7, { balance: 40_000, addedOn: "2026-03-01", unanswered: 0 }],
    [8, { balance: 10_000, addedOn: null, unanswered: 10_000 }],
  ]);

  it("is where an account added that year begins only if the household had it before", () => {
    const added = starts.get(7)!;
    expect(newBeginning(added, false)).toBe(40_000);
    expect(newBeginning(added, true)).toBe(0);
    expect(newBeginning(added, undefined)).toBe(0);
    expect(newBeginning(starts.get(8)!, true)).toBe(10_000);
  });

  it("is followed by any beginning but an added account's $0", () => {
    const added = starts.get(7)!;
    expect(followedBeginning(added, 0)).toBe(0);
    expect(followedBeginning(added, 41_000)).toBe(40_000);
    expect(followedBeginning(starts.get(8)!, 0)).toBe(10_000);
  });

  it("is offered only where nothing earlier says what the account held", () => {
    expect(firstBalanceOf(record, [record], starts)).toEqual({
      balance: 40_000,
      on: "2026-03-01",
    });
    const listed = { ...record, performanceAccountId: 8 };
    expect(firstBalanceOf(listed, [listed], starts)).toBeNull();
    // A record of the year before, and one of the account's other parts.
    for (const year of [2025, 2026])
      expect(
        firstBalanceOf(record, [record, { ...record, year }], starts),
      ).toBeNull();
  });
});

describe("the open years", () => {
  it("start after the last closed year, else at last year", () => {
    expect(firstOpenYear([closed(2023), closed(2024), open(2025)], 2027)).toBe(
      2025,
    );
    expect(firstOpenYear([open(2022)], 2026)).toBe(2025);
  });

  it("put Performance on the first one with a record", () => {
    const records = [2023, 2024, 2025, 2026].map((year) => ({ year }));
    expect(currentRecordYear([closed(2024)], records, 2026)).toBe(2025);
    expect(currentRecordYear([], [{ year: 2026 }], 2026)).toBe(2026);
    expect(currentRecordYear([], [{ year: 2023 }], 2026)).toBeNull();
    expect(currentRecordYear([], [], 2026)).toBeNull();
  });
});

const account = (id: number, ownerPersonId: number | null = 1) => ({
  id,
  institution: "Example Funds",
  accountLabel: "Alex 401k",
  ownerPersonId,
  parentCategory: "Retirement" as const,
});

describe("a year record", () => {
  it("is named after its account, with the id when another has the same name and owner", () => {
    expect(yearRecordLabel(account(1), [account(1), account(2, 2)])).toBe(
      "Alex 401k",
    );
    expect(yearRecordLabel(account(1), [account(1), account(2)])).toBe(
      "Alex 401k #1",
    );
  });

  const record = {
    ...newYearRecord({ ...account(1), performanceAccountId: 1 }, 2026, {
      beginning: 50000,
      ending: 60000.5,
    }),
    note: null,
  };

  it("starts with two balances and no money, which nobody typed", () => {
    expect(record).toMatchObject({
      beginningBalance: "50000.00",
      endingBalance: "60000.50",
      totalContributions: "0",
      yearlyGainLoss: "0",
    });
    expect(isTypedInto(record)).toBe(false);
    expect(isTypedInto({ ...record, totalContributions: "1" })).toBe(true);
    expect(isTypedInto({ ...record, note: "From the statement" })).toBe(true);
  });

  const typed = {
    ...record,
    totalContributions: "6000",
    yearlyGainLoss: "4000.50",
  };

  it("moves its beginning, and its gain only when typed and balanced", () => {
    const moved = { beginningBalance: "50100.00" };
    expect(beginningMovedTo(record, 50100)).toEqual(moved);
    // 60,000.50 - 50,100 - 6,000.
    expect(beginningMovedTo(typed, 50100)).toEqual({
      ...moved,
      yearlyGainLoss: "3900.50",
    });
    expect(beginningMovedTo({ ...typed, yearlyGainLoss: "1" }, 50100)).toEqual(
      moved,
    );
  });

  it("leaves its year without flows until one of the year's records is typed into", () => {
    const next = { ...record, year: 2027 };
    expect(untypedYears([record, typed, next, next])).toEqual(new Set([2027]));
  });
});
