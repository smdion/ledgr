/** A person's income for a year (resolvePersonYearIncome) and the household's (yearGrossIncome).
 *  Invented jobs, worked by hand. */
import { describe, expect, it } from "vitest";
import { salaryEntry } from "../../helpers/salary-entry";
import type { SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import {
  personPayByYear,
  resolvePersonYearIncome,
  yearGrossIncome,
} from "@/lib/pure/household/year-income";

const job = {
  id: 1,
  personId: 1,
  startDate: "2020-01-01",
  endDate: null,
  isSpeculative: false,
  firstCheckEarlyYear: null,
};

describe("personPayByYear", () => {
  it("takes past years from typed rows, and this year from its incomes", () => {
    const typed = (year: number, salary: string) => ({
      personId: 1,
      year,
      salary,
      bonus: "500",
    });
    const pay = personPayByYear(
      [typed(2025, "90000"), typed(2026, "95000")],
      2026,
      [
        {
          person: { id: 1 },
          income: { salary: 95_000, bonus: 500, recorded: true },
        },
        // A job with no pay recorded, and a person with no job.
        { person: { id: 2 }, income: null },
        {
          person: { id: 3 },
          income: { salary: 0, bonus: 0, recorded: false },
        },
      ],
    );
    expect(pay).toEqual([
      { personId: 1, year: 2025, salary: 90_000, bonus: 500, recorded: true },
      { personId: 1, year: 2026, salary: 95_000, bonus: 500, recorded: true },
      { personId: 3, year: 2026, salary: 0, bonus: 0, recorded: false },
    ]);
  });
});

describe("resolvePersonYearIncome", () => {
  // 100,000 at 10% is a 10,000 formula bonus; the set 4,000 is this year's.
  const map: SalaryProfileActiveMap = new Map([
    [
      1,
      salaryEntry({
        salary: 100_000,
        bonusPercent: 0.1,
        bonusOverride: { amount: 4_000, year: 2026 },
      }),
    ],
  ]);

  it("this year with no recorded row: the entry's salary and its set bonus, 4,000", () => {
    expect(
      resolvePersonYearIncome(2026, 2026, undefined, [job], map, []),
    ).toMatchObject({ salary: 100_000, bonus: 4_000, recorded: true });
  });

  it("a new year with no recorded row: last year's set bonus gives way to the formula, 10,000", () => {
    expect(
      resolvePersonYearIncome(2027, 2027, undefined, [job], map, []),
    ).toMatchObject({ salary: 100_000, bonus: 10_000, recorded: true });
  });

  it("is null, not $0, when the profile has no entry for the job", () => {
    const none: SalaryProfileActiveMap = new Map();
    expect(
      resolvePersonYearIncome(2026, 2026, undefined, [job], none, []),
    ).toBe(null);
  });

  it("a typed row keeps what was typed, with no other pay", () => {
    const row = { salary: "90000", bonus: "1000" };
    expect(
      resolvePersonYearIncome(2026, 2026, row, [job], map, []),
    ).toMatchObject({ salary: 90_000, bonus: 1_000, otherCash: 0 });
  });
});

describe("yearGrossIncome: a past year", () => {
  it("adds each person's recorded salary and bonus, and gives each person's", () => {
    const rows = new Map([
      [1, { salary: "90000", bonus: "5000" }],
      [2, { salary: "60000", bonus: null }],
    ]);
    const people = [
      { id: 1, name: "Alex" },
      { id: 2, name: "Sam" },
    ];
    expect(
      yearGrossIncome(2024, 2026, people, [], rows, new Map(), []),
    ).toMatchObject({
      grossIncome: 155_000,
      perPerson: [
        { person: people[0], income: { salary: 90_000, bonus: 5_000 } },
        { person: people[1], income: { salary: 60_000, bonus: 0 } },
      ],
    });
  });

  it("says when nobody's income was recorded", () => {
    expect(
      yearGrossIncome(2024, 2026, [{ id: 1 }], [], new Map(), new Map(), []),
    ).toMatchObject({ perPerson: [{ income: { recorded: false } }] });
  });
});

describe("yearGrossIncome: the current year's cash other pay", () => {
  // $78,000 paid biweekly from Friday January 2, 2026: 26 paydays. A $500
  // cash allowance a check and a $40 non-cash line. Gross income: 78,000 +
  // 26 × 500 = 91,000; the non-cash line stays out. A typed row of 78,000
  // keeps 78,000.
  const entry = salaryEntry({
    salary: 78_000,
    anchorPayDate: "2026-01-02",
    otherEarnings: { "1": 500, "2": 40 },
  });
  const line = (id: number, isCash: boolean) => ({
    id,
    jobId: 1,
    earningName: `Other pay ${id}`,
    isCash,
    federalTaxable: true,
    ficaTaxable: true,
  });
  const earnings = [line(1, true), line(2, false)];
  const gross = (rows: Map<number, { salary: string; bonus: string }>) =>
    yearGrossIncome(
      2026,
      2026,
      [{ id: 1 }],
      [job],
      rows,
      new Map([[1, entry]]),
      earnings,
    ).grossIncome;

  it("no typed income: $91,000, the cash pay included", () => {
    expect(gross(new Map())).toBeCloseTo(91_000, 6);
  });

  it("a typed income row keeps what was typed: $78,000", () => {
    const typed = new Map([[1, { salary: "78000", bonus: "0" }]]);
    expect(gross(typed)).toBeCloseTo(78_000, 6);
  });
});
