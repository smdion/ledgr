/** A year of 27 biweekly paydays: every payday is an ordinary check, so a percent or a per-check
 *  amount is taken 27 times, an IRS limit holds across the 27, and an amount typed for the year is
 *  spread over them. Worked by hand from the pay calendar: Thursday January 1, 2026, then every 14
 *  days to Thursday December 31. */
import { describe, expect, it } from "vitest";
import { capForRequestWithYearMoney } from "@/lib/pure/contributions/cap-request";
import { buildContribAccounts } from "@/lib/pure/contributions/paycheck-accounts";
import { coveredChecks } from "@/lib/pure/contributions/row-checks";
import { cents } from "../../fixtures/answer-key";
import { salaryEntry } from "../../helpers/salary-entry";
import { shippedLimits } from "../../helpers/tax-data";

/** A row's money this year at a $78,000 biweekly job ($3,000 a check) paid from `firstPayday`. */
const moneyThisYear = (
  over: Record<string, unknown>,
  firstPayday?: string,
  terms?: { salaryDivisor: "paydays" },
) => {
  const { employee, match } = rowsThisYear([over], firstPayday, terms)[0]!;
  return { employee, match };
};

/** Each row's money this year at that job, with `terms` over the job's own, and its check. */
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
    firstCheckEarlyYear: null,
    bonusMonth: null,
    bonusDayOfMonth: null,
    ...terms,
  };
  const rows = overs.map((over, i) => ({
    id: i + 1,
    personId: 1,
    jobId: 1 as number | null,
    performanceAccountId: null,
    accountType: "401k",
    subType: null,
    label: null,
    parentCategory: "Retirement",
    contributionMethod: "percent_of_salary" as const,
    contributionValue: "10",
    taxTreatment: "pre_tax" as const,
    employerMatchType: "percent_of_contribution" as const,
    employerMatchValue: "15",
    employerMatchRate: null,
    employerMaxMatchPct: "0.10",
    employerMatchTaxTreatment: "pre_tax" as const,
    hsaCoverageType: null,
    isPayrollDeducted: true,
    fromBonus: false,
    ownership: "individual" as const,
    ...over,
  }));
  const limits = shippedLimits(2026);
  const household = {
    people: [{ id: 1, birthYear: 1990 }],
    limits,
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
  const paydays = firstPayday === "2026-01-01" ? 27 : 26;
  const salaryDivisor = terms.salaryDivisor === "paydays" ? paydays : 26;
  const accounts = buildContribAccounts(
    pass.rows,
    [],
    78_000,
    { periodsPerYear: 26, salaryDivisor, paydays },
    { limits, ageAtYearEnd: 36 },
  );
  return pass.rows.map((row, i) => {
    const { employee, match } = money.get(row.id)!;
    const { perPeriodContribution, annualContribution } = accounts[i]!;
    return {
      employee,
      match,
      perCheck: perPeriodContribution,
      year: annualContribution,
      overBy: row.cap?.overBy ?? 0,
    };
  });
}

const noMatch = { employerMatchType: null, employerMatchValue: null };
const perCheck = (value: string) => ({
  contributionMethod: "fixed_per_period",
  contributionValue: value,
  ...noMatch,
});

describe("contrib/27-paydays [PAY-22] a year of 27 biweekly paydays (January 1 to December 31, 2026)", () => {
  it("a 401(k) percent comes out of all 27 checks, its match too", () => {
    // 10% of 3,000 = 300 a check × 27 = 8,100; 15% of it = 1,215.
    cents(moneyThisYear({}), { employee: 8100, match: 1215 });
  });

  it("an HSA at $100 a check: 2,700", () => {
    const hsa = { accountType: "hsa", taxTreatment: "hsa", ...perCheck("100") };
    cents(moneyThisYear(hsa), { employee: 2700, match: 0 });
  });

  it("an IRA paid from the bank each payday, tied to no job: 50 × 27 = 1,350", () => {
    const ira = {
      jobId: null,
      accountType: "ira",
      isPayrollDeducted: false,
      ...perCheck("50"),
    };
    cents(moneyThisYear(ira), { employee: 1350, match: 0 });
  });

  it("a payroll brokerage row counts the same 27", () => {
    const brokerage = { accountType: "brokerage", taxTreatment: "after_tax" };
    cents(moneyThisYear(brokerage), { employee: 8100, match: 1215 });
  });

  it("the limit holds across 27 checks: $925 each is 24,975, so the year stops at 24,500", () => {
    // 26 × 925 = 24,050 is under the limit; the 27th check goes past it, by 475. Every check then
    // takes the same: 24,500 ÷ 27 = 907.41, the last one too.
    const [row] = rowsThisYear([perCheck("925")]);
    cents(row!, {
      employee: 24_500,
      match: 0,
      perCheck: 907.41,
      year: 24_500,
      overBy: 475,
    });
  });

  it("an amount set for the year stays as entered, spread over the 27", () => {
    // 6,000 ÷ 27 = 222.22 a check.
    const yearly = { contributionMethod: "fixed_annual", ...noMatch };
    const [row] = rowsThisYear([{ ...yearly, contributionValue: "6000" }]);
    cents(row!, {
      employee: 6000,
      match: 0,
      perCheck: 222.22,
      year: 6000,
      overBy: 0,
    });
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

/** On June 30, 2026: 13 of the 27 checks are paid (the 13th on June 18) and 14 are left. */
describe("contrib/27-paydays-room [LIM-06, PAY-22] a yearly limit is spread evenly over 27 checks, part of it already in", () => {
  /** One contribution at a $130,000 biweekly job ($5,000 a check), with `moneyIn` recorded. */
  function onJune30(over: Record<string, unknown>, moneyIn: number) {
    const job = {
      id: 1,
      personId: 1,
      payPeriod: "biweekly" as const,
      anchorPayDate: "2026-01-01",
      startDate: "2020-01-01",
      endDate: null,
      isSpeculative: false,
      firstCheckEarlyYear: null,
      bonusMonth: null,
      bonusDayOfMonth: null,
    };
    const row = {
      id: 1,
      personId: 1,
      jobId: 1,
      performanceAccountId: 10,
      accountType: "401k",
      contributionMethod: "percent_of_salary" as const,
      contributionValue: "30",
      taxTreatment: "pre_tax",
      employerMatchType: "none" as const,
      employerMatchValue: null,
      employerMaxMatchPct: null,
      ownership: "individual" as const,
      ...over,
    };
    const pass = capForRequestWithYearMoney(
      [row],
      {
        people: [{ id: 1, birthYear: 1990 }],
        limits: shippedLimits(2026),
        filingStatus: "Single",
        taxYear: 2026,
        asOf: new Date(2026, 5, 30),
        earnings: [],
      },
      [job],
      new Map([
        [1, salaryEntry({ salary: 130_000, anchorPayDate: "2026-01-01" })],
      ]),
      new Map(),
      {
        accounts: new Map([
          [
            10,
            {
              money: { contributions: moneyIn, employerMatch: 0 },
              estimated: { contributions: 0, employerMatch: 0 },
            },
          ],
        ]),
        unlinked: new Map(),
        contributedThrough: new Map(),
        hasEnded: false,
        everyRow: [row],
        leftOut: [],
      },
    );
    return {
      value: pass.rows[0]!.cappedValue!,
      year: pass.yearMoney().get(1)!.employee,
    };
  }

  it("a 401(k) at 30% of pay: 24,500 ÷ 27 = 907.41 a check, before June 30 and after", () => {
    // 13 × 907.41 = 11,796.30 is in. (24,500 − 11,796.30) ÷ 14 = 907.41 a check, of 5,000.
    const { value, year } = onJune30({}, (24_500 / 27) * 13);
    cents(5_000 * (value / 100), 907.41);
    cents(year, 24_500);
  });

  it("a family HSA at $400 a check: 8,750 ÷ 27 = 324.07 a check, before June 30 and after", () => {
    // 13 × 324.07 = 4,212.96 is in. (8,750 − 4,212.96) ÷ 14 = 324.07.
    const hsa = {
      accountType: "hsa",
      taxTreatment: "hsa",
      hsaCoverageType: "family",
      ...perCheck("400"),
    };
    const { value, year } = onJune30(hsa, (8_750 / 27) * 13);
    cents(value, 324.07);
    cents(year, 8_750);
  });

  it("less in so far: the 14 checks left share what the limit leaves", () => {
    // 24,500 − 10,000 = 14,500, ÷ 14 = 1,035.71 a check.
    const { value, year } = onJune30({}, 10_000);
    cents(5_000 * (value / 100), 1_035.71);
    cents(year, 24_500);
  });
});

describe("Projected after a job change: the old job's money takes room under the new job's limit", () => {
  it.each([
    ["its own account", 20],
    ["the old job's account", 10],
  ])("the new job pays into %s: 12,500", (_, newAccount) => {
    // $10,000 twice a month is $240,000 a year. The old job's 12 checks to June 30 put in 10% of
    // 120,000 = 12,000. The new job's 12 checks from July 1 plan 20% of 120,000 = 24,000, held to
    // 24,500 − 12,000 = 12,500.
    const job = (id: number, startDate: string, endDate: string | null) => ({
      id,
      personId: 1,
      payPeriod: "semimonthly" as const,
      anchorPayDate: null,
      startDate,
      endDate,
      isSpeculative: false,
      firstCheckEarlyYear: null,
      bonusMonth: null,
      bonusDayOfMonth: null,
    });
    const row = (id: number, account: number, contributionValue: string) => ({
      id,
      personId: 1,
      jobId: id,
      performanceAccountId: account,
      accountType: "401k",
      contributionMethod: "percent_of_salary" as const,
      contributionValue,
      taxTreatment: "pre_tax",
      employerMatchType: "none" as const,
      employerMatchValue: null,
      employerMaxMatchPct: null,
      ownership: "individual" as const,
    });
    const rows = [row(1, 10, "10"), row(2, newAccount, "20")];
    const pay = salaryEntry({ salary: 240_000, payPeriod: "semimonthly" });
    const pass = capForRequestWithYearMoney(
      rows,
      {
        people: [{ id: 1, birthYear: 1990 }],
        limits: shippedLimits(2026),
        filingStatus: "Single",
        taxYear: 2026,
        asOf: new Date(2026, 9, 10),
        earnings: [],
      },
      [job(1, "2020-01-01", "2026-06-30"), job(2, "2026-07-01", null)],
      new Map([
        [1, pay],
        [2, pay],
      ]),
      new Map(),
      {
        accounts: new Map([
          [
            10,
            {
              money: { contributions: 12_000, employerMatch: 0 },
              estimated: { contributions: 0, employerMatch: 0 },
            },
          ],
        ]),
        unlinked: new Map(),
        contributedThrough: new Map(),
        hasEnded: false,
        everyRow: rows,
        leftOut: [],
      },
    );
    cents(pass.projected().yearMoney().get(2)!.employee, 12_500);
  });
});

describe("coveredChecks: the checks a row's yearly money covers", () => {
  const basis = { periodsPerYear: 26, salaryDivisor: 26, paydays: 27 };
  it.each([
    ["percent_of_salary", 26],
    [null, 26],
    ["fixed_per_period", 26],
    ["fixed_monthly", 27],
    ["fixed_annual", 27],
  ] as const)("%s: %s", (contributionMethod, checks) => {
    expect(coveredChecks({ contributionMethod }, basis)).toBe(checks);
  });

  it("the salary over the paydays: a percent covers 27, a per-check amount still 26", () => {
    const byPaydays = { ...basis, salaryDivisor: 27 };
    const covered = (
      contributionMethod: "percent_of_salary" | "fixed_per_period",
    ) => coveredChecks({ contributionMethod }, byPaydays);
    expect(covered("percent_of_salary")).toBe(27);
    expect(covered("fixed_per_period")).toBe(26);
  });
});
