/**
 * Answer key, other pay in Contributions' pay. Worked by hand, never read
 * from `src/`. Invented household: one person at $78,000 a year, paid
 * biweekly from Friday January 2, 2026 (26 paydays: the last December 18).
 * Unless a case says so, $500 of cash, federal-taxable other pay a check.
 *
 * Total compensation and the savings rate count salary, bonus and the
 * cash other pay. The IRA and 415(c) caps count salary, bonus and the
 * federal-taxable other pay (IRC 219(f)(1), Reg. 1.415(c)-2(b)). Year
 * to date counts the checks paid and a bonus once its check is paid.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { salaryEntry } from "../../helpers/salary-entry";
import { jobPay } from "@/lib/pure/contributions/annual-additions";
import { capForRequestWithYearMoney } from "@/lib/pure/contributions/cap-request";
import { payByView } from "@/lib/pure/contributions/view-pay";
import { jobPayThrough } from "@/lib/pure/paycheck/ended-job-pay";
import { payCalendarDay } from "@/lib/utils/date";

type Line = { isCash: boolean; federalTaxable: boolean; perCheck: number };
const CASH: Line = { isCash: true, federalTaxable: true, perCheck: 500 };

/** The cap pass's pay for the job, and each view's pay, as of `asOf`. */
function payOn(
  asOf: Date,
  opts: { lines?: Line[]; bonus?: number; divisor?: "paydays" } = {},
) {
  const lines = opts.lines ?? [CASH];
  const divisor = opts.divisor ? { salaryDivisor: opts.divisor } : {};
  const job = {
    id: 1,
    personId: 1,
    payPeriod: "biweekly" as const,
    anchorPayDate: "2026-01-02",
    startDate: "2020-01-01",
    endDate: null,
    isSpeculative: false,
    firstCheckEarlyYear: null,
    bonusMonth: 12,
    bonusDayOfMonth: 18,
    ...divisor,
  };
  const earnings = lines.map((line, k) => ({
    id: k + 1,
    jobId: 1,
    earningName: `Other pay ${k + 1}`,
    isCash: line.isCash,
    federalTaxable: line.federalTaxable,
    ficaTaxable: line.federalTaxable,
  }));
  const entry = salaryEntry({
    salary: 78_000,
    anchorPayDate: job.anchorPayDate,
    ...divisor,
    otherEarnings: Object.fromEntries(
      lines.map((line, k) => [String(k + 1), line.perCheck]),
    ),
    bonusOverride: opts.bonus
      ? { year: asOf.getFullYear(), amount: opts.bonus }
      : null,
  });
  const household = {
    people: [{ id: 1, birthYear: 1990 }],
    limits: {},
    filingStatus: "Single",
    taxYear: asOf.getFullYear(),
    asOf,
    earnings,
  };
  const { jobPay: pays } = capForRequestWithYearMoney(
    [],
    household,
    [job],
    new Map([[1, entry]]),
    new Map(),
  );
  const pay = pays[0]!;
  const day = payCalendarDay(asOf);
  const view = payByView([{ job, pay }], day, 0);
  // Net Worth's pay so far for the same job on the same day.
  const terms = { salary: 78_000, bonusGross: opts.bonus ?? 0, earnings: [] };
  const netWorth =
    lines.length === 0 ? jobPayThrough(job, terms, day).gross : null;
  return { pay, view, netWorth };
}

const MAY_15 = new Date(2026, 4, 15);

describe("answer key: other pay in Contributions' pay", () => {
  it("contrib/PAY26-A [PAY-26] $500 cash a check: Total compensation $91,000, the rate 17.2%", () => {
    // 78,000 + 26 × 500 = 91,000. $15,620 saved with the match:
    // 15,620 ÷ 91,000 = 0.1716 (over the salary alone it read 20.0%).
    const { pay, view } = payOn(MAY_15);
    cents(pay.totalComp, 91_000);
    cents(view.projected, 91_000);
    expect(15_620 / view.projected).toBeCloseTo(0.1716, 4);
  });

  it("contrib/PAY26-B [PAY-26] a $40 non-cash taxable line counts for the caps, not in Total compensation", () => {
    // Caps: 78,000 + 26 × (500 + 40) = 92,040. Shown: 78,000 + 26 × 500.
    const imputed = { isCash: false, federalTaxable: true, perCheck: 40 };
    const { pay } = payOn(MAY_15, { lines: [CASH, imputed] });
    cents(jobPay(pay), 92_040);
    cents(pay.totalComp, 91_000);
  });

  it("contrib/PAY26-C [PAY-26] $500 cash that isn't federal-taxable is shown, and the caps leave it out", () => {
    const untaxed = { isCash: true, federalTaxable: false, perCheck: 500 };
    const { pay } = payOn(MAY_15, { lines: [untaxed] });
    cents(jobPay(pay), 78_000);
    cents(pay.totalComp, 91_000);
  });

  it("contrib/PAY26-E [LIM-26] a December bonus not yet paid stays out of Year to date", () => {
    // Ten checks by May 15 (Jan 2 to May 8): 78,000 × 10/26 + 10 × 500 =
    // 35,000. The $7,800 bonus is on December 18's check: Year-end
    // 78,000 + 13,000 + 7,800 = 98,800 (spread by checks it read 38,000).
    const { view } = payOn(MAY_15, { bonus: 7_800 });
    cents(view.ytd, 35_000);
    cents(view.blended, 98_800);
  });

  it("contrib/PAY26-H [LIM-26] on December 31 Year to date is the Year-end pay", () => {
    const { view } = payOn(new Date(2026, 11, 31), { bonus: 7_800 });
    cents(view.ytd, 98_800);
    cents(view.blended, 98_800);
  });

  // 2027 has 27 paydays on this calendar: Friday January 1 to Friday
  // December 31 (December 18, 2026 + 14 days, then every 14 days).
  it("contrib/PAY26-G [PAY-26] 27 paydays: each check is 1/26 of the salary, so the year pays $81,000", () => {
    // Default divisor: 78,000 ÷ 26 = 3,000 a check, × 27 = 81,000 paid.
    const { pay } = payOn(new Date(2027, 4, 14), { lines: [] });
    cents(pay.totalComp, 81_000);
    cents(jobPay(pay), 81_000);
    const dec31 = payOn(new Date(2027, 11, 31), { lines: [] });
    cents(dec31.view.ytd, 81_000);
    cents(dec31.view.blended, 81_000);
    cents(dec31.netWorth!, 81_000);
  });

  it("contrib/PAY26-I [PAY-26] 27 paydays, salary ÷ paydays: the year pays $78,000", () => {
    // 78,000 ÷ 27 = 2,888.89 a check, × 27 = 78,000.
    const opts = { lines: [], divisor: "paydays" as const };
    const { pay } = payOn(new Date(2027, 4, 14), opts);
    cents(pay.totalComp, 78_000);
    const dec31 = payOn(new Date(2027, 11, 31), opts);
    cents(dec31.view.ytd, 78_000);
    cents(dec31.view.blended, 78_000);
    cents(dec31.netWorth!, 78_000);
  });
});
