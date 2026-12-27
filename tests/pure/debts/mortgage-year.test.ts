/** A calendar year's scheduled mortgage interest, worked by hand. Invented loans.
 *  12,000 at 12% a year is 1% a month; the payment is 1,066.19. By month: Nov 2025 interest
 *  120.00 (balance left 11,053.81), Dec 110.54 (10,098.16), Jan 2026 100.98 (9,132.95),
 *  Feb 91.33. The twelfth and last payment is Oct 2026. */
import { describe, expect, it } from "vitest";
import { mortgageYear } from "@/lib/pure/debts/mortgage-year";

const LOAN = {
  id: 1,
  name: "Home",
  isActive: true,
  refinancedFromId: null,
  paidOffDate: null,
  originalLoanAmount: "12000",
  interestRate: "0.12",
  termYears: 1,
  principalAndInterest: "1066.19",
  firstPaymentDate: "2025-11-01",
  apiBalance: null,
  apiBalanceDate: null,
};
const FEBRUARY = new Date("2026-02-15T12:00:00Z");
const over = (year: number, asOf = FEBRUARY) => ({
  year,
  inProgress: false,
  asOf,
});
const soFar = { year: 2026, inProgress: true, asOf: FEBRUARY };

describe("mortgageYear", () => {
  it("adds the interest of the year's own payments", () => {
    expect(mortgageYear([LOAN], [], over(2025)).interest).toBe(230.54);
  });

  it("stops at today in the year in progress", () => {
    expect(mortgageYear([LOAN], [], soFar).interest).toBe(192.31);
  });

  it("has no figure before the first payment year, or with no loan", () => {
    expect(mortgageYear([LOAN], [], over(2024)).interest).toBeNull();
    expect(mortgageYear([], [], over(2025)).interest).toBeNull();
  });

  it("is 0 once the loan is paid off", () => {
    const later = new Date("2028-02-15T12:00:00Z");
    expect(mortgageYear([LOAN], [], over(2027, later)).interest).toBe(0);
  });

  it("counts a payment due on Dec 31 in its year", () => {
    const loan = { ...LOAN, firstPaymentDate: "2025-12-31" };
    expect(mortgageYear([loan], [], over(2025)).interest).toBe(120);
  });

  it("leaves out an inactive loan with no end date, as its balance does", () => {
    const loan = { ...LOAN, isActive: false };
    expect(mortgageYear([loan], [], over(2025)).interest).toBeNull();
  });

  it("says when the balance is a live one: this year's, never a past year's", () => {
    const loan = {
      ...LOAN,
      apiBalance: "9000",
      apiBalanceDate: "2026-02-10",
    };
    expect(mortgageYear([loan], [], soFar).liveBalance).toBe(true);
    // Closed before its Dec 31.
    expect(mortgageYear([loan], [], over(2026)).liveBalance).toBe(true);
    expect(mortgageYear([loan], [], over(2025)).liveBalance).toBe(false);
    expect(mortgageYear([LOAN], [], soFar).liveBalance).toBe(false);
  });
});
