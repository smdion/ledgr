/**
 * Answer key, paycheck edges no test reached (the 2026-11-08 test-suite
 * review § 3, survivors P4 and P6; v0.10.5 overnight batch 3). Worked by
 * hand from the publications first, never read from `src/`. Invented
 * jobs only.
 *
 * Citations: IRC 3121(a)(1) with 3121(a)(5)(G) and 125 (the Social
 * Security base, $184,500 in 2026, is measured on FICA wages: cafeteria-
 * plan money never uses it); Pub 15 (2026) § 7 (a bonus at the flat 22%)
 * and § 9 (6.2% to the base, 1.45% Medicare); Pub 15 (2026) § 5 and the
 * W-2 instructions (wages count in the year they're paid: a bonus paid
 * with the last check before the job ends is that job's pay this year).
 */
import { describe, expect, it } from "vitest";
import { payCalendarDayOf } from "@/lib/utils/date";
import { cents } from "../../fixtures/answer-key";
import { account, deduction, job } from "../fixtures/paycheck-answer-key";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { yearEarnings } from "@/lib/pure/paycheck/person-paycheck";
import { yearTotals } from "@/lib/pure/paycheck/year-totals";

describe("answer key: the wage base on FICA wages", () => {
  it("paycheck/PAY16-P4 [PAY-16] § 125 money leaves the bonus room under the base", () => {
    // Single 2026, $187,200 biweekly ($7,200 a check), § 125 health $200
    // a check: FICA wages 7,000 × 26 = 182,000, under 184,500. A $10,000
    // undated bonus (after the regular checks): room 184,500 − 182,000 =
    // 2,500, SS 6.2% × 2,500 = 155.00; Medicare 1.45% × 10,000 = 145.00
    // (year Medicare wages 192,000 < 200,000: no surtax). FICA 300.00.
    // Judged on gross (187,200, past the base) the room would be 0.
    const b = calculatePaycheck(
      job({
        salary: 187_200,
        period: "biweekly",
        bonus: 10_000,
        deductions: [deduction("Health", 200, "pre_tax")],
      }),
    ).bonusEstimate;
    cents(b.bonusFica, 300);
  });
});

describe("answer key: a job paying part of the year over the wage base", () => {
  // Single 2026, no deductions, $240,000 paid monthly ($20,000 a check).
  // Worksheet 1A: 240,000 − 8,600 = 231,400; Single row 209,275:
  // 41,024 + 32% × 22,125 = 48,104 ÷ 12 = 4,008.67 a check. Six checks
  // this year are $120,000 from this employer: under the $184,500 base
  // (IRC 3121(a)(1)) and the $200,000 line (IRC 3102(f)). So every
  // check: SS 6.2% × 20,000 = 1,240.00; Medicare 1.45% × 20,000 =
  // 290.00; take-home 20,000 − 4,008.67 − 1,240 − 290 = 14,461.33.
  const monthly = (c: { bonus?: number } = {}) =>
    job({ salary: 240_000, period: "monthly", ...c });
  const perCheck = (p: ReturnType<typeof calculatePaycheck>) => ({
    ficaSS: p.ficaSS,
    ficaMedicare: p.ficaMedicare,
    netPay: p.netPay,
  });
  const expected = { ficaSS: 1_240, ficaMedicare: 290, netPay: 14_461.33 };

  it("paycheck/PAY13-W8 [PAY-13] a job from July 1 pays full Social Security on each of its six checks", () => {
    const p = calculatePaycheck({
      ...monthly(),
      startDate: new Date("2026-07-01"),
    });
    cents(perCheck(p), expected);
    expect(p.warnings).toEqual([]);
  });

  it("paycheck/PAY13-W8:ended [PAY-10] a job ending June 30 pays full Social Security on each of its six checks", () => {
    // Checks January 2 through June 2: six of $20,000, the same $120,000.
    const p = calculatePaycheck({
      ...monthly(),
      endDate: payCalendarDayOf("2026-06-30"),
    });
    cents(perCheck(p), expected);
  });

  it("paycheck/PAY16-W8 [PAY-16] the bonus's Social Security room is the wage base less this job's own checks", () => {
    // From July 1 with an undated $30,000 bonus (after the regular
    // checks): room 184,500 − 120,000 = 64,500, so SS 6.2% × 30,000 =
    // 1,860.00; Medicare 1.45% × 30,000 = 435.00; wages 150,000 stay
    // under 200,000, so no surtax. FICA 2,295.00.
    const p = calculatePaycheck({
      ...monthly({ bonus: 30_000 }),
      startDate: new Date("2026-07-01"),
    });
    cents(p.bonusEstimate.bonusFica, 2_295);
  });
});

describe("answer key: the 2027 wage base", () => {
  it("paycheck/PAY10-Y27 [PAY-10] 2027 Social Security stops at the $192,300 base inside check 13", () => {
    // Single 2027, $390,000 biweekly from Friday January 8 (26 checks of
    // 15,000). After 12 checks YTD 180,000: check 12 is 6.2% × 15,000 =
    // 930.00. Check 13 has 192,300 − 180,000 = 12,300 of room: 762.60.
    // Check 14 on: none. Year 6.2% × 192,300 = 11,922.60 (Pub 15 (2027)
    // What's New; IRC 3121(a)(1)).
    const r = calculatePaycheck(
      job({ salary: 390_000, period: "biweekly", year: 2027 }),
    );
    const ss = r.yearSchedule.map((p) => p.ficaSS);
    expect(ss).toHaveLength(26);
    cents(
      { check12: ss[11]!, check13: ss[12]!, check14: ss[13]! },
      { check12: 930, check13: 762.6, check14: 0 },
    );
    cents(Math.round(ss.reduce((a, b) => a + b, 0) * 100) / 100, 11_922.6);
  });
});

describe("answer key: a part-year job's HSA FICA-exempt cap", () => {
  // Single 2026, $60,000 paid monthly from July 1 ($5,000 a check, six
  // checks this year). HSA $300 a check through payroll, FICA-exempt to a
  // $2,400 cap (IRC 3121(a)(5)(C) via § 125). Six checks share the cap:
  // 2,400 ÷ 6 = 400 a check, so all $300 is outside FICA. FICA wages
  // 5,000 − 300 = 4,700: SS 6.2% = 291.40; Medicare 1.45% = 68.15.
  const fromJuly = (c: { bonus?: number } = {}) => ({
    ...job({
      salary: 60_000,
      period: "monthly",
      ...c,
      accounts: [
        account({
          name: "HSA",
          perCheck: 300,
          checks: 6,
          treatment: "hsa",
          fromBonus: true,
          ficaExemptAnnualCap: 2_400,
        }),
      ],
    }),
    startDate: new Date("2026-07-01"),
  });

  it("paycheck/PAY04-W9 [PAY-04] the cap is spread over the job's own six checks", () => {
    const p = calculatePaycheck(fromJuly());
    cents(
      { ficaWages: p.ficaWages, ss: p.ficaSS, medicare: p.ficaMedicare },
      { ficaWages: 4_700, ss: 291.4, medicare: 68.15 },
    );
  });

  it("paycheck/PAY04-W9:27 [PAY-04] in a 27-payday year only the checks that carry the HSA share its cap", () => {
    // $52,000 biweekly ($2,000 a check, divisor 26) from Thursday January
    // 1: 27 paydays, the 27th (December 31) takes no HSA (PAY-22). From
    // July 1, paydays 14 to 27 are the job's; 14 to 26 carry the $200
    // HSA. Cap 2,340 ÷ 13 = 180 a check outside FICA. FICA wages 2,000 −
    // 180 = 1,820: SS 6.2% = 112.84; Medicare 1.45% = 26.39.
    const p = calculatePaycheck({
      ...job({
        salary: 52_000,
        period: "biweekly",
        accounts: [
          {
            ...account({
              name: "HSA",
              perCheck: 200,
              checks: 13,
              treatment: "hsa",
              ficaExemptAnnualCap: 2_340,
            }),
            extraCheck: { coveredChecks: 26, takesNothing: true },
          },
        ],
      }),
      anchorPayDate: new Date("2026-01-01"),
      startDate: new Date("2026-07-01"),
    });
    cents(
      { ficaWages: p.ficaWages, ss: p.ficaSS, medicare: p.ficaMedicare },
      { ficaWages: 1_820, ss: 112.84, medicare: 26.39 },
    );
  });

  it("paycheck/PAY04-W9:bonus [PAY-16] the bonus's HSA takes the cap the job's checks leave", () => {
    // Regular checks use 6 × 300 = 1,800 of the 2,400; the bonus's $300
    // fits in the 600 left. Bonus FICA wages 10,000 − 300 = 9,700; room
    // 184,500 − 28,200 is ample: SS 601.40, Medicare 140.65; FICA 742.05.
    const b = calculatePaycheck(fromJuly({ bonus: 10_000 })).bonusEstimate;
    cents(
      { fica: b.bonusFica, ficaWages: b.bonusFicaWages },
      { fica: 742.05, ficaWages: 9_700 },
    );
  });
});

describe("answer key: a job's last check", () => {
  it("paycheck/PAY25-P6 [PAY-25] a bonus paid with the last check before the end date is this year's pay", () => {
    // Single 2026, $104,000 biweekly from Friday January 2 ($4,000 a
    // check); the job's last day is Friday June 5, check 12 (January 2 +
    // 11 × 14 days). A $10,000 bonus dated June 5 is paid with that check.
    // Year: 12 × 4,000 = 48,000 salary + 10,000 bonus = 58,000 gross.
    const input = job({
      salary: 104_000,
      period: "biweekly",
      bonus: 10_000,
      bonusMonth: 6,
      bonusDay: 5,
    });
    const paycheck = calculatePaycheck({
      ...input,
      endDate: payCalendarDayOf("2026-06-05"),
    });
    const { earnings } = yearEarnings(
      { id: 1, employerName: "Acme", startDate: "2026-01-02" },
      paycheck,
      26,
      104_000,
      [],
      [],
      () => ({
        endedJobs: [],
        years: [],
        undatedBonusEmployers: [],
        withheld: { federal: 0, fica: 0 },
      }),
      {},
    );
    cents(
      { salary: earnings.salary, bonus: earnings.bonus, gross: earnings.gross },
      { salary: 48_000, bonus: 10_000, gross: 58_000 },
    );
  });

  it("paycheck/PAY33-end [PAY-33] the Projected year of a job ending this year is its checks to its last day", () => {
    // The same job, no bonus: its last day Friday June 5 is check 12, so
    // its year is 12 × 4,000 = 48,000 gross, not 26 × 4,000 = 104,000 to
    // December 31. The Projected panel sums every row of the schedule.
    const paycheck = calculatePaycheck({
      ...job({ salary: 104_000, period: "biweekly" }),
      endDate: payCalendarDayOf("2026-06-05"),
    });
    const year = yearTotals(paycheck.yearSchedule, 1, 26);
    cents(year.gross, 48_000);
  });
});
