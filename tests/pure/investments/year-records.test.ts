/** Which years are open, the year Performance is on, and what a year record holds
 *  (lib/pure/investments/year-records.ts), on invented accounts. */
import { describe, expect, it } from "vitest";
import {
  beginningMovedTo,
  currentRecordYear,
  figuresThroughAfter,
  firstOpenYear,
  isTypedInto,
  newYearRecord,
  untypedYears,
  yearRecordLabel,
} from "@/lib/pure/investments/year-records";

const closed = (year: number) => ({ year, isFinalized: true });
const open = (year: number) => ({ year, isFinalized: false });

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

describe("the day a record's contributions run through", () => {
  const flows = {
    totalContributions: "6000",
    employerContributions: "1500",
    distributions: "0",
    rollovers: "0",
    fees: "0",
  };
  const none = {
    ...flows,
    totalContributions: "0",
    employerContributions: "0",
  };
  const known = (figuresThrough: string | null, stored = flows) => ({
    ...stored,
    year: 2026,
    figuresThrough,
  });
  const JUL_15 = "2026-07-15";

  it("is today once contributions are typed over, held inside the record's year", () => {
    const more = { ...flows, employerContributions: "1600" };
    expect(figuresThroughAfter(known("2026-06-30"), more, JUL_15)).toBe(JUL_15);
    expect(figuresThroughAfter(known(null, none), flows, "2027-01-20")).toBe(
      "2026-12-31",
    );
  });

  it("stays when the same amounts are saved, or only a fee changed", () => {
    for (const saved of [
      { ...flows, totalContributions: "6000.00" },
      { ...flows, fees: "25" },
    ])
      expect(figuresThroughAfter(known("2026-06-30"), saved, JUL_15)).toBe(
        "2026-06-30",
      );
  });

  it("is the fill's day, never earlier than before or later than today", () => {
    const more = { ...flows, totalContributions: "6500" };
    const filledTo = (day: string) =>
      figuresThroughAfter(known("2026-06-30"), more, JUL_15, day);
    expect(filledTo("2026-07-10")).toBe("2026-07-10");
    expect(filledTo("2026-06-01")).toBe("2026-06-30");
    expect(filledTo("2026-08-01")).toBe(JUL_15);
  });

  it("is none with nothing recorded, and last year's end with only a withdrawal", () => {
    expect(figuresThroughAfter(known(null, none), none, JUL_15)).toBeNull();
    const withdrawal = { ...none, distributions: "300" };
    expect(figuresThroughAfter(known(null, none), withdrawal, JUL_15)).toBe(
      "2025-12-31",
    );
  });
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
