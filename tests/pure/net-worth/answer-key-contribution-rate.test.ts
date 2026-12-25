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
import { householdPaySoFar } from "@/lib/pure/net-worth/pay-so-far";
import { payCalendarDayOf } from "@/lib/utils/date";

/** One person's monthly job and its year's pay, priced through `day`. */
const paySoFar = (
  job: { startDate: string; bonusMonth?: number },
  income: { salary: number; bonus: number },
  day: string,
) =>
  householdPaySoFar(
    [{ person: { id: 1 }, income }],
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
        { person: { id: 1 }, income: { salary: 125_000, bonus: 0 } },
        { person: { id: 2 }, income: { salary: 0, bonus: 0 } },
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

  it("networth/H17:past [HH-77] a finished year, $20,000 in on $125,000 is 16.0%", () => {
    // 20,000 ÷ 125,000 = 0.16.
    cents(contributionRate({ paySoFar: 125_000 }, 20_000)!, 0.16);
  });
});
