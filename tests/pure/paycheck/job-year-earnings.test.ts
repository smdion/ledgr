/**
 * One job's year from its paycheck: its checks inside the year and their earnings. Invented
 * jobs only; 2026 tables.
 */
import { describe, expect, it } from "vitest";
import { payCalendarDayOf } from "@/lib/utils/date";
import { cents } from "../../fixtures/answer-key";
import { job } from "../fixtures/paycheck-answer-key";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { jobYearEarnings } from "@/lib/pure/paycheck/job-year-earnings";

const yearOf = (paycheck: ReturnType<typeof calculatePaycheck>) =>
  jobYearEarnings({
    salary: 104_000,
    divisor: 26,
    paycheck,
    contributionAccounts: [],
    deductions: [],
  });

describe("jobYearEarnings", () => {
  it("a job held all year: every check, $104,000", () => {
    const y = yearOf(
      calculatePaycheck(job({ salary: 104_000, period: "biweekly" })),
    );
    expect(y.paid.checks).toEqual([{ salary: 104_000, count: 26 }]);
    cents(y.earnings.salary, 104_000);
  });

  it("a job ending June 5: its 12 checks, $48,000, and a bonus paid with the last", () => {
    // Biweekly from Friday January 2: check 12 is June 5; 12 × 4,000 = 48,000.
    const input = job({
      salary: 104_000,
      period: "biweekly",
      bonus: 10_000,
      bonusMonth: 6,
      bonusDay: 5,
    });
    const y = yearOf(
      calculatePaycheck({ ...input, endDate: payCalendarDayOf("2026-06-05") }),
    );
    expect(y.paid.checks).toEqual([{ salary: 104_000, count: 12 }]);
    cents(y.paid.gross, 48_000);
    cents(y.paid.bonusGross, 10_000);
    cents(y.earnings.salary, 48_000);
    cents(y.earnings.gross, 58_000);
  });
});
