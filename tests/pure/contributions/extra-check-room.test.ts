/** A year's extra payday: the checks a row's yearly money covers, and whether the row is in an IRS
 *  limit group (the cap pass's verdict), so a check past them takes nothing from it. */
import { describe, expect, it } from "vitest";
import { extraCheckFields } from "@/lib/pure/contributions/extra-check-room";
import type { CappedContribution } from "@/lib/pure/contributions/contribution-caps";
import { capForRequestWithYearMoney } from "@/lib/pure/contributions/cap-request";
import { cents } from "../../fixtures/answer-key";
import { salaryEntry } from "../../helpers/salary-entry";
import { shippedLimits } from "../../helpers/tax-data";

const basis = { periodsPerYear: 26, salaryDivisor: 26, paydays: 27 };
const cap = (maxEmployee: number | null): CappedContribution => ({
  group: "401k",
  annual: 12_500,
  cappedAnnual: 12_500,
  overBy: 0,
  limit: 24_500,
  maxEmployee,
  othersShare: 0,
  reason: null,
});
const row = (rowCap?: CappedContribution) => ({
  capPassed: true as const,
  contributionMethod: "percent_of_salary" as const,
  ...(rowCap ? { cap: rowCap, othersInGroup: 0 } : {}),
});

/** A row's money this year at a $78,000 biweekly job ($3,000 a check) paid from `firstPayday`. */
const moneyThisYear = (
  over: Record<string, unknown>,
  firstPayday?: string,
  terms?: { salaryDivisor: "paydays" },
) => rowsThisYear([over], firstPayday, terms)[0]!;

/** Each row's money this year at that job, with `terms` over the job's own. */
function rowsThisYear(
  overs: Record<string, unknown>[],
  firstPayday = "2026-01-01",
  terms: { salaryDivisor?: "paydays" } = {},
) {
  const job = {
    id: 1,
    personId: 1,
    payPeriod: "biweekly" as const,
    anchorPayDate: firstPayday,
    startDate: "2020-01-01",
    endDate: null,
    isSpeculative: false,
    bonusMonth: null,
    bonusDayOfMonth: null,
    ...terms,
  };
  const rows = overs.map((over, i) => ({
    id: i + 1,
    personId: 1,
    jobId: 1,
    performanceAccountId: null,
    accountType: "brokerage",
    contributionMethod: "percent_of_salary" as const,
    contributionValue: "10",
    taxTreatment: "after_tax",
    employerMatchType: "percent_of_contribution" as const,
    employerMatchValue: "15",
    employerMaxMatchPct: "0.10",
    isPayrollDeducted: true,
    ownership: "individual" as const,
    ...over,
  }));
  const household = {
    people: [{ id: 1, birthYear: 1990 }],
    limits: shippedLimits(2026),
    filingStatus: "Single",
    taxYear: 2026,
    asOf: new Date(2026, 4, 15),
    earnings: [],
  };
  const entry = salaryEntry({ salary: 78_000, anchorPayDate: firstPayday });
  const pass = capForRequestWithYearMoney(
    rows,
    household,
    [job],
    new Map([[1, entry]]),
    new Map(),
  );
  const money = pass.yearMoney();
  return rows.map(({ id }) => {
    const { employee, match } = money.get(id)!;
    return { employee, match };
  });
}

describe("contrib/extra-payday [PAY-22] a year of 27 biweekly paydays (January 1 to December 31, 2026)", () => {
  it("a payroll brokerage row counts all 27 checks, its employer money too", () => {
    // 10% of 3,000 = 300 a check × 27 = 8,100; 15% of it = 1,215.
    cents(moneyThisYear({}), { employee: 8100, match: 1215 });
  });

  it("a 401(k) row counts 26", () => {
    // 300 × 26 = 7,800; 15% = 1,170.
    const k401 = { accountType: "401k", taxTreatment: "pre_tax" };
    cents(moneyThisYear(k401), { employee: 7800, match: 1170 });
  });

  it("an amount set for the year, or paid outside payroll, stays as entered", () => {
    const none = { employerMatchType: null, employerMatchValue: null };
    const yearly = { contributionMethod: "fixed_annual", ...none };
    const expected = { employee: 6000, match: 0 };
    cents(moneyThisYear({ ...yearly, contributionValue: "6000" }), expected);
    const bank = { isPayrollDeducted: false, ...none };
    cents(moneyThisYear(bank), { employee: 7800, match: 0 });
  });

  it("a monthly row matched with it: one match, on the pay of all 27 checks", () => {
    // 10% of 78,000 ÷ 26 × 27 = 8,100, and 100 × 12 = 1,200: 9,300 put in. The match counts at
    // most 10% of the 81,000 paid = 8,100; 15% of it = 1,215.
    const monthly = { contributionMethod: "fixed_monthly" };
    const rows = rowsThisYear([{}, { ...monthly, contributionValue: "100" }]);
    expect(rows.map((r) => Math.round(r.employee))).toEqual([8100, 1200]);
    expect(rows[0]!.match + rows[1]!.match).toBeCloseTo(1215, 2);
  });

  it("$300 a check, the salary over the year's 27 paydays: matched on that salary", () => {
    // 300 × 27 = 8,100. The checks pay 78,000 ÷ 27 × 27 = 78,000, so the match counts at most
    // 7,800; 15% of it = 1,170.
    const each = {
      contributionMethod: "fixed_per_period",
      contributionValue: "300",
    };
    const money = moneyThisYear(each, undefined, { salaryDivisor: "paydays" });
    cents(money, { employee: 8100, match: 1170 });
  });

  it("a year of 26 paydays: 26 checks", () => {
    const money = moneyThisYear({}, "2026-01-02");
    cents(money, { employee: 7800, match: 1170 });
  });
});

describe("extraCheckFields", () => {
  it("a row in a limit group, however much room is left: its covered checks, and it is limited", () => {
    expect(extraCheckFields(row(cap(24_500)), basis)).toEqual({
      extraCheck: { coveredChecks: 26, takesNothing: true },
    });
  });

  it("a limit group with no bound sized: still limited", () => {
    expect(extraCheckFields(row(cap(null)), basis)).toEqual({
      extraCheck: { coveredChecks: 26, takesNothing: true },
    });
  });

  it("a row in no limit group: its covered checks, and it takes its usual amount", () => {
    expect(extraCheckFields(row(), basis)).toEqual({
      extraCheck: { coveredChecks: 26, takesNothing: false },
    });
  });

  it("a year with no payday past the covered ones: no fields", () => {
    expect(
      extraCheckFields(row(cap(24_500)), { ...basis, paydays: 26 }),
    ).toEqual({});
  });
});
