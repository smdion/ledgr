/**
 * Answer key, Net Worth's contribution rate on the yearly comparison.
 * Worked by hand, never read from `src/`. Invented households: $125,000
 * of gross pay a year, paid monthly on the 1st.
 *
 * A rate is money in over pay of the same period: a past year's
 * contributions over its pay, and the current year's contributions so
 * far over its pay so far (the checks paid, and a bonus once paid).
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { contributionRate } from "@/lib/pure/net-worth/contribution-rate";
import {
  householdPaySoFar,
  paidShareOfYear,
} from "@/lib/pure/net-worth/pay-so-far";
import { payCalendarDayOf } from "@/lib/utils/date";
import {
  jobYearIncomeTotal,
  yearGrossIncome,
} from "@/lib/pure/household/year-income";
import { salaryEntry } from "../../helpers/salary-entry";

/** A year's income with no other pay unless given (cash per check). */
const yearIncome = (salary: number, bonus: number, cashPerCheck = 0) => ({
  salary,
  salaryPaid: salary,
  bonus,
  otherCash: 0,
  earnings: cashPerCheck
    ? [
        {
          name: "Allowance",
          amount: cashPerCheck,
          isCash: true,
          federalTaxable: true,
          ficaTaxable: true,
        },
      ]
    : [],
  recorded: true,
});

/** One person's monthly job and its year's pay, priced through `day`. */
const paySoFar = (
  job: { startDate: string; bonusMonth?: number },
  pay: { salary: number; bonus: number },
  day: string,
) =>
  householdPaySoFar(
    [{ person: { id: 1 }, income: yearIncome(pay.salary, pay.bonus) }],
    [
      {
        id: 1,
        personId: 1,
        payPeriod: "monthly",
        anchorPayDate: "2026-01-01",
        startDate: job.startDate,
        endDate: null,
        bonusMonth: job.bonusMonth ?? null,
        bonusDayOfMonth: null,
      },
    ],
    payCalendarDayOf(day),
  );

describe("answer key: contribution rate", () => {
  it("networth/H17 [HH-77] half-way through the year, $10,000 in on $125,000 a year is 16.0%", () => {
    // Checks January 1 to June 1: six of 125,000 ÷ 12. Pay so far 62,500;
    // 10,000 ÷ 62,500 = 0.16.
    const pay = paySoFar(
      { startDate: "2025-03-01" },
      { salary: 125_000, bonus: 0 },
      "2026-06-30",
    );
    cents(pay!, 62_500);
    cents(contributionRate({ paySoFar: pay }, 10_000)!, 0.16);
  });

  it("networth/H17:started [HH-77] a job started July 1: $10,000 in by September 30 is 32.0%", () => {
    // Its checks July 1, August 1, September 1: 3 × 125,000 ÷ 12 = 31,250.
    // 10,000 ÷ 31,250 = 0.32 (a full year's pay × the share of its checks
    // paid read 62,500 and 16%).
    const pay = paySoFar(
      { startDate: "2026-07-01" },
      { salary: 125_000, bonus: 0 },
      "2026-09-30",
    );
    cents(pay!, 31_250);
    cents(contributionRate({ paySoFar: pay }, 10_000)!, 0.32);
  });

  it("networth/H17:bonus [HH-77] a December bonus not yet paid isn't pay so far", () => {
    // $100,000 salary and a $25,000 December bonus. By June 30: six checks,
    // 50,000; the bonus is paid on December 1's check. 10,000 ÷ 50,000 =
    // 0.20 (the year's 125,000 × half read 62,500 and 16%).
    const pay = paySoFar(
      { startDate: "2025-03-01", bonusMonth: 12 },
      { salary: 100_000, bonus: 25_000 },
      "2026-06-30",
    );
    cents(pay!, 50_000);
    cents(contributionRate({ paySoFar: pay }, 10_000)!, 0.2);
  });

  it("networth/H17:no-pay [HH-77] a person with no pay and no job leaves the other's pay so far", () => {
    // Person 1: $125,000, six checks by June 30 = 62,500. Person 2: a
    // recorded $0 year and no job, so no pay to time. 10,000 ÷ 62,500.
    const pay = householdPaySoFar(
      [
        { person: { id: 1 }, income: yearIncome(125_000, 0) },
        { person: { id: 2 }, income: yearIncome(0, 0) },
      ],
      [
        {
          id: 1,
          personId: 1,
          payPeriod: "monthly",
          anchorPayDate: "2026-01-01",
          startDate: "2025-03-01",
          endDate: null,
          bonusMonth: null,
          bonusDayOfMonth: null,
        },
      ],
      payCalendarDayOf("2026-06-30"),
    );
    cents(pay!, 62_500);
    cents(contributionRate({ paySoFar: pay }, 10_000)!, 0.16);
  });

  it("networth/H17:cash [HH-77] $500 of cash other pay a check counts in pay so far: $6,000 on $35,000 is 17.1%", () => {
    // $78,000 paid biweekly from Friday January 2, 2026. By May 15, ten
    // checks (Jan 2 to May 8): 78,000 × 10/26 + 10 × 500 = 35,000.
    // 6,000 ÷ 35,000 = 0.1714 (the salary alone, 30,000, read 20.0%).
    const pay = householdPaySoFar(
      [{ person: { id: 1 }, income: yearIncome(78_000, 0, 500) }],
      [
        {
          id: 1,
          personId: 1,
          payPeriod: "biweekly",
          anchorPayDate: "2026-01-02",
          startDate: "2020-01-01",
          endDate: null,
          bonusMonth: null,
          bonusDayOfMonth: null,
        },
      ],
      payCalendarDayOf("2026-05-15"),
    );
    cents(pay!, 35_000);
    cents(contributionRate({ paySoFar: pay }, 6_000)!, 6_000 / 35_000);
  });

  it("networth/PAY26-F [PAY-26] the year's gross income with no typed income adds the cash other pay: $91,000", () => {
    // The same job: 78,000 + 26 × 500 = 91,000 is the figure a finalize
    // with no typed income stores.
    const job = {
      id: 1,
      personId: 1,
      startDate: "2020-01-01",
      endDate: null,
      isSpeculative: false,
    };
    const entry = salaryEntry({
      salary: 78_000,
      anchorPayDate: "2026-01-02",
      otherEarnings: { "1": 500 },
    });
    const rows = [
      {
        id: 1,
        jobId: 1,
        earningName: "Allowance",
        isCash: true,
        federalTaxable: true,
        ficaTaxable: true,
      },
    ];
    const gross = yearGrossIncome(
      2026,
      2026,
      [{ id: 1 }],
      [job],
      new Map(),
      new Map([[1, entry]]),
      new Date(2026, 4, 15),
      rows,
    );
    cents(gross.grossIncome, 91_000);
  });

  describe("a 27-payday year counts every payday", () => {
    // $78,000 paid biweekly from Friday January 1, 2027, with $500 of cash
    // a check: the 27th payday is Friday December 31. On the default
    // divisor each check is 78,000 ÷ 26 = 3,000.
    const job = {
      id: 1,
      personId: 1,
      startDate: "2020-01-01",
      endDate: null,
      isSpeculative: false,
    };
    const rows = [
      {
        id: 1,
        jobId: 1,
        earningName: "Allowance",
        isCash: true,
        federalTaxable: true,
        ficaTaxable: true,
      },
    ];
    const grossOn = (divisor?: "paydays") =>
      yearGrossIncome(
        2027,
        2027,
        [{ id: 1 }],
        [job],
        new Map(),
        new Map([
          [
            1,
            salaryEntry({
              salary: 78_000,
              anchorPayDate: "2027-01-01",
              otherEarnings: { "1": 500 },
              ...(divisor ? { salaryDivisor: divisor } : {}),
            }),
          ],
        ]),
        new Date(2027, 4, 15),
        rows,
      );

    it("networth/PAY26-J [PAY-26] default divisor: 27 × 3,000 + 27 × 500 = $94,500", () => {
      cents(grossOn().grossIncome, 94_500);
    });

    it('networth/PAY26-K [PAY-26] "paydays" divisor: 27 × 78,000/27 + 27 × 500 = $91,500', () => {
      cents(grossOn("paydays").grossIncome, 91_500);
    });

    it("networth/PAY26-L [HH-77] pay so far on December 31 equals the year's gross income: $94,500", () => {
      const pay = householdPaySoFar(
        grossOn().perPerson,
        [
          {
            ...job,
            payPeriod: "biweekly",
            anchorPayDate: "2027-01-01",
            bonusMonth: null,
            bonusDayOfMonth: null,
          },
        ],
        payCalendarDayOf("2027-12-31"),
      );
      cents(pay!, 94_500);
    });
  });

  it("networth/PAY26-M [HH-77] the share of the year so far weighs each job by its salary, bonus and cash other pay: 40.06%", () => {
    // By Friday May 15, 2026. Job 1: $78,000 biweekly from Friday January
    // 2 with $500 cash a check, 10 of 26 checks paid; its year is 78,000 +
    // 26 × 500 = 91,000. Job 2: $91,000 monthly on the 1st, 5 of 12 paid.
    // (10/26 × 91,000 + 5/12 × 91,000) ÷ 182,000 = 0.400641. Salary and
    // bonus alone weighed job 1 at 78,000: 0.401874.
    const jobs = [
      { id: 1, personId: 1, payPeriod: "biweekly", anchor: "2026-01-02" },
      { id: 2, personId: 2, payPeriod: "monthly", anchor: "2026-01-01" },
    ] as const;
    const counted = jobs.map((j) => ({
      id: j.id,
      personId: j.personId,
      payPeriod: j.payPeriod,
      anchorPayDate: j.anchor,
      startDate: "2020-01-01",
      endDate: null,
      bonusMonth: null,
      bonusDayOfMonth: null,
      isSpeculative: false,
    }));
    const salaries = new Map([
      [
        1,
        salaryEntry({
          salary: 78_000,
          anchorPayDate: "2026-01-02",
          otherEarnings: { "1": 500 },
        }),
      ],
      [
        2,
        salaryEntry({
          salary: 91_000,
          payPeriod: "monthly",
          anchorPayDate: "2026-01-01",
        }),
      ],
    ]);
    const rows = [
      {
        id: 1,
        jobId: 1,
        earningName: "Allowance",
        isCash: true,
        federalTaxable: true,
        ficaTaxable: true,
      },
    ];
    const share = paidShareOfYear(
      counted,
      (job) => jobYearIncomeTotal(2026, 2026, job, salaries, rows),
      payCalendarDayOf("2026-05-15"),
    );
    cents(share, (10 / 26 + 5 / 12) / 2, 1e-6);
  });

  it("networth/H17:past [HH-77] a finished year, $20,000 in on $125,000 is 16.0%", () => {
    // 20,000 ÷ 125,000 = 0.16.
    cents(contributionRate({ paySoFar: 125_000 }, 20_000)!, 0.16);
  });
});
