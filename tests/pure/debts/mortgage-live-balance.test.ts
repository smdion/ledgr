/**
 * A mortgage with a linked lender runs from the lender's balance.
 *
 * $330,000 at 6.25% for 30 years is $2,031.87 a month. After 36 payments the schedule leaves
 * $317,636.91; the lender says $300,000, from extra payments nobody typed in. From $300,000 the
 * same payment takes 283 more months, not 324, and $273,137.24 of interest, not $340,685.46
 * (each month: balance × 6.25% ÷ 12 to the cent, the rest off the balance).
 */
import { describe, expect, it } from "vitest";
import { calculateMortgage } from "@/lib/pure/debts/mortgage";
import { liveBalanceOf } from "@/lib/pure/debts/live-balance";
import { compareRefinance } from "@/lib/pure/debts/refinance";
import type {
  MortgageExtraPayment,
  MortgageLoanInput,
} from "@/lib/pure/debts/mortgage.types";
import { sumBy } from "@/lib/utils/math";

// First payment February 1, 2023, so the 36th is January 1, 2026.
const loan: MortgageLoanInput = {
  id: 1,
  name: "Home",
  originalBalance: 330_000,
  interestRate: 0.0625,
  termMonths: 360,
  startDate: new Date("2023-02-01"),
  monthlyPI: 2_031.87,
  isActive: true,
};
const linked: MortgageLoanInput = {
  ...loan,
  apiBalance: 300_000,
  apiBalanceDate: new Date("2026-01-10"),
};
const ASKED = new Date("2026-01-20T12:00:00Z");

const run = (
  of: MortgageLoanInput,
  over: {
    asOfDate?: Date;
    currentDate?: Date;
    extraPayments?: MortgageExtraPayment[];
  } = {},
) =>
  calculateMortgage({
    loans: [of],
    extraPayments: [],
    whatIfScenarios: [
      { id: 1, label: "$200 more", extraMonthlyPrincipal: 200, loanId: 1 },
    ],
    asOfDate: ASKED,
    ...over,
  });
const interestLeft = (r: ReturnType<typeof run>) =>
  sumBy(
    r.loans[0]!.amortizationSchedule.filter((row) => row.date > ASKED),
    (row) => row.interest,
  );

describe("a mortgage with a linked lender", () => {
  it("counts the months and interest left from the lender's balance", () => {
    const before = run(loan);
    expect(before.loans[0]!.remainingMonths).toBe(324);
    expect(interestLeft(before)).toBeCloseTo(340_685.46, 2);

    const after = run(linked);
    const home = after.loans[0]!;
    expect(home.currentBalance).toBe(300_000);
    expect(home.calculatedBalance).toBe(317_636.91);
    expect(home.remainingMonths).toBe(283);
    expect(home.monthsAheadOfSchedule).toBe(41);
    expect(home.payoffDate).toEqual(new Date("2049-08-01T12:00:00Z"));
    expect(interestLeft(after)).toBeCloseTo(273_137.24, 2);
    expect(home.totalInterestSaved).toBeCloseTo(340_685.46 - 273_137.24, 2);
  });

  it("keeps the payments before the balance's date as scheduled", () => {
    const past = (of: MortgageLoanInput) =>
      run(of).loans[0]!.amortizationSchedule.slice(0, 36);
    expect(past(linked)).toEqual(past(loan));
  });

  // At 5.5% for 30 years $300,000 costs $313,211.66 of interest, $5,000 to close.
  it("compares a refinance with the interest really left", () => {
    const { netSavings } = compareRefinance({
      balance: 300_000,
      monthlyPI: 2_031.87,
      remainingInterest: interestLeft(run(linked)),
      annualRate: 0.055,
      termYears: 30,
      closingCosts: 5_000,
    });
    expect(netSavings).toBeCloseTo(-45_074.88, 0);
  });

  it("runs a what-if from the same balance: $200 more a month takes 232 months", () => {
    const [whatIf] = run(linked).whatIfResults;
    expect(whatIf!.monthsSaved).toBe(283 - 232);
    expect(whatIf!.interestSaved).toBeCloseTo(273_137.24 - 217_391.18, 2);
  });

  it("takes an extra payment made since the lender's date once, and an older one never again", () => {
    const paid = (date: string) =>
      run(linked, {
        extraPayments: [{ loanId: 1, date: new Date(date), amount: 10_000 }],
      }).loans[0]!;
    const next = (date: string) =>
      paid(date).amortizationSchedule.find((row) => row.date > ASKED)!;
    // February's payment: 300,000 × 6.25% ÷ 12 = 1,562.50 of interest, 469.37 off the balance.
    expect(next("2026-01-05").balance).toBe(299_530.63);
    expect(next("2026-01-15").balance).toBe(289_530.63);
    expect(next("2026-02-20").balance).toBe(289_530.63);
  });

  it("runs from a lender still owed money when the typed extras had paid the loan off", () => {
    const home = run(linked, {
      extraPayments: [
        { loanId: 1, date: new Date("2025-06-01"), amount: 400_000 },
      ],
    }).loans[0]!;
    expect(home.calculatedBalance).toBe(0);
    expect(home.remainingMonths).toBe(283);
  });

  it("has nothing left once the lender says $0", () => {
    const home = run({ ...linked, apiBalance: 0 }).loans[0]!;
    expect(home.remainingMonths).toBe(0);
    expect(home.payoffDate).toEqual(new Date("2026-01-01T12:00:00Z"));
  });

  it("counts a payment due on the balance's own day as made", () => {
    const onPayday = { ...linked, apiBalanceDate: new Date("2026-01-01") };
    expect(run(onPayday).loans[0]!.remainingMonths).toBe(283);
  });

  it("runs from the date asked about when the balance has none", () => {
    const undated = { ...linked, apiBalanceDate: undefined };
    expect(run(undated).loans[0]!.remainingMonths).toBe(283);
  });
});

describe("liveBalanceOf", () => {
  const asked = (day: string, current = day, end?: Date) =>
    liveBalanceOf(
      linked,
      new Date(`${day}T12:00:00`),
      new Date(`${current}T12:00:00`),
      end,
    );
  it("applies from the balance's own date, to a running loan asked about now", () => {
    expect(asked("2026-01-10")).toEqual({
      balance: 300_000,
      asOf: new Date("2026-01-10T12:00:00Z"),
    });
    expect(asked("2026-01-09")).toBeUndefined();
    expect(asked("2025-12-31", "2026-03-01")).toBeUndefined();
    expect(asked("2026-03-01", "2026-03-01", ASKED)).toBeUndefined();
  });
});
