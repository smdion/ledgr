/**
 * The mortgage reads the as-of on the household's calendar day, not on the
 * UTC day of the instant: the what-if's first extra month and the Paid Off
 * Date check. Near midnight the two differ: behind UTC the evening is already
 * tomorrow in UTC, ahead of UTC the morning is still yesterday. Made-up loan.
 */
import { afterAll, describe, expect, it } from "vitest";
import { calculateMortgage } from "@/lib/pure/debts/mortgage";
import { owedMortgageBalance } from "@/lib/pure/debts/mortgage-balance";
import type { MortgageLoanInput } from "@/lib/pure/debts/mortgage.types";

const loan = (
  overrides: Partial<MortgageLoanInput> = {},
): MortgageLoanInput => ({
  id: 1,
  name: "Example Loan",
  originalBalance: 200_000,
  interestRate: 0.06,
  termMonths: 360,
  startDate: new Date("2020-01-01"),
  monthlyPI: 1199.1,
  isActive: true,
  ...overrides,
});

const savedTz = process.env.TZ;
afterAll(() => {
  process.env.TZ = savedTz;
});

/** The mortgage result in `tz` as of `instant`, with a +$200 a month what-if. */
const at = (tz: string, instant: string, loans: MortgageLoanInput[]) => {
  process.env.TZ = tz;
  return calculateMortgage({
    loans,
    extraPayments: [],
    whatIfScenarios: [{ label: "+$200", extraMonthlyPrincipal: 200 }],
    asOfDate: new Date(instant),
  });
};

/** One loan's result in `tz` as of `instant`. */
const oneLoanAt = (
  tz: string,
  instant: string,
  input: Partial<MortgageLoanInput> = {},
) => at(tz, instant, [loan(input)]);

/** The balance owed in `tz` at `instant`, and each loan's own balance. */
const owedAt = (tz: string, instant: string, loans: MortgageLoanInput[]) => {
  const r = at(tz, instant, loans);
  const each = [...r.loans, ...r.historicalLoans].map((l) => l.currentBalance);
  return { total: owedMortgageBalance(r, loans, new Date(instant)), each };
};

describe("mortgage what-if: the first extra month is the month after the local day", () => {
  it("behind UTC, the evening of a month's last day (Chicago)", () => {
    // 20:00 CST on Jan 31 is 02:00 UTC on Feb 1: the extras start in February.
    const evening = oneLoanAt("America/Chicago", "2026-01-31T20:00:00-06:00");
    const noon = oneLoanAt("America/Chicago", "2026-01-31T12:00:00-06:00");
    expect(evening.whatIfResults).toEqual(noon.whatIfResults);
  });

  it("ahead of UTC, the morning of a month's first day (Tokyo)", () => {
    // 08:00 JST on Feb 1 is 23:00 UTC on Jan 31: the extras start in March.
    const morning = oneLoanAt("Asia/Tokyo", "2026-02-01T08:00:00+09:00");
    const noon = oneLoanAt("Asia/Tokyo", "2026-02-01T12:00:00+09:00");
    expect(morning.whatIfResults).toEqual(noon.whatIfResults);
  });

  it("the evening of Dec 31 starts them in January (Chicago)", () => {
    // 20:00 CST on Dec 31 is 02:00 UTC on Jan 1.
    const evening = oneLoanAt("America/Chicago", "2026-12-31T20:00:00-06:00");
    const noon = oneLoanAt("America/Chicago", "2026-12-31T12:00:00-06:00");
    expect(evening.whatIfResults).toEqual(noon.whatIfResults);
  });
});

describe("mortgage Paid Off Date: owed until the local day reaches it", () => {
  const paidOff = { paidOffDate: new Date("2026-08-07") };

  it("behind UTC, the evening before it still owes (Chicago)", () => {
    // 20:00 CDT on Aug 6 is 01:00 UTC on Aug 7, the Paid Off Date.
    const r = oneLoanAt(
      "America/Chicago",
      "2026-08-06T20:00:00-05:00",
      paidOff,
    );
    expect(r.loans[0]!.currentBalance).toBeGreaterThan(0);
  });

  it("ahead of UTC, the morning of it owes nothing (Tokyo)", () => {
    // 08:00 JST on Aug 7 is 23:00 UTC on Aug 6.
    const r = oneLoanAt("Asia/Tokyo", "2026-08-07T08:00:00+09:00", paidOff);
    expect(r.loans[0]!.currentBalance).toBe(0);
  });

  it("an inactive loan's Paid Off Date reads the same day as an active one's", () => {
    const loans = [loan({ ...paidOff, isActive: false })];
    expect(
      owedAt("America/Chicago", "2026-08-06T20:00:00-05:00", loans).total,
    ).toBeGreaterThan(0);
    expect(owedAt("Asia/Tokyo", "2026-08-07T08:00:00+09:00", loans).total).toBe(
      0,
    );
  });

  it("a refinance hand-off owes exactly one loan near midnight (Chicago, Tokyo)", () => {
    // The new loan's first payment is Sep 1: the old loan ends, and the new one
    // is owed from, Aug 1 at 12:00 UTC (a schedule date).
    const loans = [
      loan({ isActive: false }),
      loan({
        id: 2,
        name: "Example Refinance",
        originalBalance: 150_000,
        monthlyPI: 899.33,
        startDate: new Date("2026-09-01"),
        refinancedFromId: 1,
      }),
    ];
    for (const [tz, instant] of [
      ["America/Chicago", "2026-07-31T20:00:00-05:00"],
      ["Asia/Tokyo", "2026-08-01T08:00:00+09:00"],
      ["America/Chicago", "2026-08-01T20:00:00-05:00"],
    ] as const) {
      const { total, each } = owedAt(tz, instant, loans);
      expect(total).toBeGreaterThan(0);
      expect(each).toContain(total);
    }
  });

  it("so does one handed over on a typed payoff day", () => {
    const loans = [
      loan({ isActive: false, paidOffDate: new Date("2026-07-14") }),
      loan({
        id: 2,
        originalBalance: 150_000,
        startDate: new Date("2026-09-01"),
        refinancedFromId: 1,
      }),
    ];
    for (const [tz, instant, isNew] of [
      // 20:00 CDT on Jul 13 is Jul 14 in UTC; 08:00 JST on Jul 14 is Jul 13.
      ["America/Chicago", "2026-07-13T20:00:00-05:00", false],
      ["Asia/Tokyo", "2026-07-14T08:00:00+09:00", true],
    ] as const) {
      const { total } = owedAt(tz, instant, loans);
      if (isNew) expect(total).toBe(150_000);
      else expect(total).toBeGreaterThan(150_000);
    }
  });

  it("the evening of Dec 31 still owes a Jan 1 payoff (Chicago)", () => {
    // 20:00 CST on Dec 31 is 02:00 UTC on Jan 1, the Paid Off Date.
    const r = oneLoanAt("America/Chicago", "2026-12-31T20:00:00-06:00", {
      paidOffDate: new Date("2027-01-01"),
    });
    expect(r.loans[0]!.currentBalance).toBeGreaterThan(0);
  });
});
