/**
 * What finalizing a Performance year writes (lib/pure/investments/
 * finalize-year.ts), on an invented household. The writes themselves, in one
 * transaction, are pinned by tests/baseline's finalize pins.
 */
import { describe, expect, it } from "vitest";
import {
  finalizedAnnualFields,
  nearestToYearEnd,
} from "@/lib/pure/investments/finalize-year";
import { yearGrossIncome } from "@/lib/pure/household/year-income";

const sums = {
  beginBal: 1000,
  contribs: 100.005,
  gainLoss: 50,
  endBal: 1150,
  employer: 10,
  distributions: 0,
  fees: 0,
  rollovers: 0,
};
const lifetime = {
  lifetimeGains: 250,
  lifetimeContributions: 900,
  lifetimeMatch: 40,
};

describe("finalizedAnnualFields", () => {
  it("locks the row and writes each figure to the cent, the return to six places", () => {
    const fields = finalizedAnnualFields({ sums, lifetime });
    expect(fields).toMatchObject({
      isFinalized: true,
      isCurrentYear: false,
      beginningBalance: "1000.00",
      endingBalance: "1150.00",
      // 50 / (1000 + 100.005 / 2)
      annualReturnPct: "0.047619",
      lifetimeMatch: "40.00",
    });
    const noCapital = { ...sums, beginBal: 0, contribs: 0 };
    expect(
      finalizedAnnualFields({ sums: noCapital, lifetime }).annualReturnPct,
    ).toBeNull();
  });
});

describe("yearGrossIncome", () => {
  it("sums each person's recorded salary and bonus, and gives each person's", () => {
    const rows = new Map([
      [1, { salary: "90000", bonus: "5000" }],
      [2, { salary: "60000", bonus: null }],
    ]);
    const people = [
      { id: 1, name: "Alex" },
      { id: 2, name: "Sam" },
    ];
    expect(
      yearGrossIncome(
        2024,
        2026,
        people,
        [],
        rows,
        new Map(),
        new Date(2026, 5, 1),
        [],
      ),
    ).toMatchObject({
      grossIncome: 155000,
      perPerson: [
        {
          person: people[0],
          income: { salary: 90000, bonus: 5000, otherCash: 0, recorded: true },
        },
        {
          person: people[1],
          income: { salary: 60000, bonus: 0, otherCash: 0, recorded: true },
        },
      ],
    });
  });

  it("says when nobody's income for a past year was recorded", () => {
    expect(
      yearGrossIncome(
        2024,
        2026,
        [{ id: 1 }],
        [],
        new Map(),
        new Map(),
        new Date(2026, 5, 1),
        [],
      ),
    ).toMatchObject({ perPerson: [{ income: { recorded: false } }] });
  });
});

describe("the tax-location split", () => {
  it("takes the snapshot nearer Dec 31, either side", () => {
    const before = { id: 1, snapshotDate: "2025-12-20" };
    const after = { id: 2, snapshotDate: "2026-01-02" };
    expect(nearestToYearEnd("2025-12-31", [before, after])).toEqual([after]);
    expect(nearestToYearEnd("2025-12-31", [before, undefined])).toEqual([
      before,
    ]);
    expect(nearestToYearEnd("2025-12-31", [undefined, undefined])).toEqual([]);
  });
});
