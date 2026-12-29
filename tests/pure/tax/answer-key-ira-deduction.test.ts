/**
 * Answer key: the Traditional IRA deduction (the private answer key, § Limits C90–C114), worked by
 * hand from IRC 219(b) and (g) and Pub 590-A (2025) Worksheet 1-2, never read from `src/`.
 *
 * The ranges, 219(g)(3)(B) and (7) as indexed:
 *   a plan at work, Single and head of household  2025  79,000–89,000   (Notice 2024-80 p. 4)
 *                                                 2026  81,000–91,000   (Notice 2025-67 p. 4)
 *                                                 2027  83,000–93,000   (Notice 2026-66 p. 4)
 *   a plan at work, married filing jointly        2025 126,000–146,000; 2026 129,000–149,000;
 *                                                 2027 133,000–153,000  (the same pages)
 *   only the spouse has one, jointly              2026 242,000–252,000 (the joint Roth IRA's)
 * The function is fed the shipped tax data, so a wrong range there fails here too.
 *
 * Limits: 7,500 in 2026 and 2027, 8,600 from 50; 7,000 in 2025. The reduction is the limit × (income −
 * start) ÷ width; what is left rounds UP to the next $10, and any amount above 0 is at least 200.
 *
 * Not written: C108–C111, married filing separately (Ledgr has no such status).
 */
import { describe, expect, it } from "vitest";
import {
  iraDeductionOf,
  type IraDeductionRow,
} from "@/lib/pure/tax/ira-deduction";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import { taxDataLimitMap } from "../../helpers/tax-data";
import { cents } from "../../fixtures/answer-key";

const shippedLimits = (year: number) =>
  Object.fromEntries(
    [...taxDataLimitMap()].flatMap(([key, value]) =>
      key.startsWith(`${year}:`) ? [[key.slice(5), value]] : [],
    ),
  );

const row = (
  personId: number,
  accountType: IraDeductionRow["accountType"],
  employee: number,
  more: Partial<IraDeductionRow> = {},
): IraDeductionRow => ({
  personId,
  accountType,
  preTax: true,
  leftOutOfWages: accountType === "401k",
  employee,
  employer: 0,
  ...more,
});

type Case = {
  income: number;
  status?: ReturnFilingStatus;
  year?: number;
  age?: number;
  /** Into person 1's Traditional IRA; default the most the limit takes. */
  gives?: number;
  /** Who has a plan at work: person 1, their spouse (person 2). */
  covered?: readonly number[];
  limits?: Record<string, number>;
};

/** Person 1's deduction; on a joint return person 2 is their spouse. */
function deduction({
  income,
  status = "Single",
  year = 2026,
  age = 45,
  gives,
  covered = [1],
  limits = shippedLimits(year),
}: Case): number {
  const most = (year === 2025 ? 7_000 : 7_500) + (age >= 50 ? 1_100 : 0);
  const joint = status === "MFJ";
  const people = [
    { id: 1, spouseId: joint ? 2 : null, birthYear: year - age },
    ...(joint ? [{ id: 2, spouseId: 1, birthYear: year - age }] : []),
  ];
  return iraDeductionOf(
    [
      row(1, "ira", gives ?? most),
      ...covered.map((id) => row(id, "401k", 5_000)),
    ],
    { taxYear: year, filingStatus: status, limits, people },
  )(income);
}

describe("answer key: a Traditional IRA deduction with a plan at work", () => {
  it("limits/C90 [TAX-33] Single at the start (81,000): 7,500", () => {
    cents(deduction({ income: 81_000 }), 7_500);
  });
  it("limits/C91 [TAX-33] $0.75 off rounds away (81,001): 7,500", () => {
    // 7,500 × 1 / 10,000 = 0.75; 7,499.25 rounds up to 7,500.
    cents(deduction({ income: 81_001 }), 7_500);
  });
  it("limits/C92 [TAX-33] Single halfway (86,000): 3,750", () => {
    cents(deduction({ income: 86_000 }), 3_750);
  });
  it("limits/C93 [TAX-33] Single halfway at 50 (86,000): 4,300", () => {
    cents(deduction({ income: 86_000, age: 50 }), 4_300);
  });
  it("limits/C94 [TAX-33] the $200 floor (90,999): 200", () => {
    // 7,499.25 off leaves 0.75, rounded up to 10, then 200 (219(g)(2)(B)).
    cents(deduction({ income: 90_999 }), 200);
  });
  it("limits/C95 [TAX-33] Single at the end (91,000): 0", () => {
    cents(deduction({ income: 91_000 }), 0);
  });
  it("limits/C96 [TAX-33] head of household halfway (86,000): 3,750", () => {
    cents(deduction({ income: 86_000, status: "HOH" }), 3_750);
  });
  it("limits/C97 [TAX-33] joint at the start (129,000): 7,500", () => {
    cents(deduction({ income: 129_000, status: "MFJ" }), 7_500);
  });
  it("limits/C98 [TAX-33] joint halfway (139,000): 3,750", () => {
    // 7,500 × 10,000 / 20,000 = 3,750 off (a joint range is 20,000 wide).
    cents(deduction({ income: 139_000, status: "MFJ" }), 3_750);
  });
  it("limits/C99 [TAX-33] joint halfway at 50 (139,000): 4,300", () => {
    cents(deduction({ income: 139_000, status: "MFJ", age: 50 }), 4_300);
  });
  it("limits/C100 [TAX-33] joint, the $200 floor (148,999): 200", () => {
    cents(deduction({ income: 148_999, status: "MFJ" }), 200);
  });
  it("limits/C101 [TAX-33] joint at the end (149,000): 0", () => {
    cents(deduction({ income: 149_000, status: "MFJ" }), 0);
  });
  it("limits/C112 [TAX-33] 2025 joint at 39 (126,500): 6,830", () => {
    // 7,000 × 500 / 20,000 = 175 off; 6,825 rounds up to 6,830. Pub 590-A's
    // Example 1 prints 6,825, against its own line 6 and 219(g)(2)(C).
    cents(
      deduction({ income: 126_500, status: "MFJ", year: 2025, age: 39 }),
      6_830,
    );
  });
  it("limits/C113 [TAX-33] $150 in at 90,999: all 150", () => {
    // The limit is reduced, not the contribution: the smaller of 150 and 200.
    cents(deduction({ income: 90_999, gives: 150 }), 150);
  });
  it("limits/C114 [TAX-33] 7,500 in at 86,000: 3,750 of it isn't deducted", () => {
    cents(7_500 - deduction({ income: 86_000, gives: 7_500 }), 3_750);
  });
  it("limits/IRA-25S [TAX-33] 2025 Single halfway (84,000): 3,500", () => {
    // 7,000 × 5,000 / 10,000 = 3,500 off.
    cents(deduction({ income: 84_000, year: 2025 }), 3_500);
  });
  it("limits/IRA-27S [TAX-33] 2027 Single at 85,500: 5,630", () => {
    // 7,500 × 2,500 / 10,000 = 1,875 off; 5,625 rounds up to 5,630.
    cents(deduction({ income: 85_500, year: 2027 }), 5_630);
  });
  it("limits/IRA-27J [TAX-33] 2027 joint at 139,500: 5,070", () => {
    // 7,500 × 6,500 / 20,000 = 2,437.50 off; 5,062.50 rounds up to 5,070.
    cents(deduction({ income: 139_500, status: "MFJ", year: 2027 }), 5_070);
  });
});

describe("answer key: only the spouse has a plan at work, or no one does", () => {
  const spouse = { status: "MFJ", covered: [2] } as const;
  it("limits/C102 [TAX-33] at the start (242,000): 7,500", () => {
    cents(deduction({ income: 242_000, ...spouse }), 7_500);
  });
  it("limits/C103 [TAX-33] halfway (247,000): 3,750", () => {
    cents(deduction({ income: 247_000, ...spouse }), 3_750);
  });
  it("limits/C104 [TAX-33] at the end (252,000): 0", () => {
    cents(deduction({ income: 252_000, ...spouse }), 0);
  });
  it("limits/C105 [TAX-33] joint at 140,000, the spouse with a plan: 3,380", () => {
    // 7,500 × 11,000 / 20,000 = 4,125 off; 3,375 rounds up to 3,380.
    cents(deduction({ income: 140_000, status: "MFJ" }), 3_380);
  });
  it("limits/C106 [TAX-33] joint at 140,000, the other spouse: 7,500", () => {
    cents(deduction({ income: 140_000, ...spouse }), 7_500);
  });
  it("limits/C107 [TAX-33] Single with no plan at work (500,000): 7,500", () => {
    cents(deduction({ income: 500_000, covered: [] }), 7_500);
  });
});

describe("iraDeductionOf", () => {
  const people = [{ id: 1, spouseId: null, birthYear: 1981 }];
  const on = (
    rows: IraDeductionRow[],
    filingStatus: ReturnFilingStatus | null,
  ) =>
    iraDeductionOf(rows, {
      taxYear: 2026,
      filingStatus,
      limits: shippedLimits(2026),
      people,
      // Over the range's end, 91,000: a plan at work leaves nothing to deduct.
    })(95_000);

  it("deducts nothing for someone with a plan at work when the year has no range", () => {
    const limits = { ira_limit: 7_500, ira_catchup_limit: 1_100 };
    expect(deduction({ income: 60_000, limits })).toBe(0);
  });

  it("deducts nothing when the year's IRA limit or the filing status isn't known", () => {
    expect(deduction({ income: 60_000, covered: [], limits: {} })).toBe(0);
    expect(on([row(1, "ira", 7_500)], null)).toBe(0);
  });

  it("counts employer money alone as a plan at work, and an HSA not at all", () => {
    const ira = row(1, "ira", 7_500);
    const match = row(1, "401k", 0, { employer: 1_000 });
    expect(on([ira, match], "Single")).toBe(0);
    expect(on([ira, row(1, "401k", 0)], "Single")).toBe(7_500);
    expect(on([ira, row(1, "hsa", 2_000)], "Single")).toBe(7_500);
  });

  it("leaves out Roth money and money the wages already leave out", () => {
    const roth = row(1, "ira", 3_000, { preTax: false });
    const payroll = row(1, "ira", 2_000, { leftOutOfWages: true });
    expect(on([roth, payroll, row(1, "ira", 1_000)], "Single")).toBe(1_000);
  });
});
