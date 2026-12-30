/**
 * The Paycheck page's year panel: the pressed view's checks, over the jobs that view counts. Its
 * totals sum the year schedule's checks (Social Security at the full rate until the wage base),
 * not the average check times the checks paid.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

import { AnnualSummary } from "@/components/paycheck/annual-summary";
import { paidThrough, sumPaid } from "@/lib/pure/household/income-by-view";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import type { PeriodBreakdown } from "@/lib/pure/paycheck/paycheck.types";
import { PERSON_A_PAYCHECK_INPUT } from "../pure/fixtures";

const { bonusEstimate } = calculatePaycheck(PERSON_A_PAYCHECK_INPUT);
const row = (
  periodNumber: number,
  netPay: number,
  ficaSS: number,
): PeriodBreakdown => ({
  periodNumber,
  gross: 1000,
  preTaxDeductions: 0,
  federalWithholding: 100,
  ficaSS,
  ficaMedicare: 14.5,
  postTaxDeductions: 0,
  netPay,
  bonusGross: 0,
  bonusWithholding: 0,
  bonusFica: 0,
});
const empty = (periodNumber: number) => ({
  ...row(periodNumber, 0, 0),
  gross: 0,
  federalWithholding: 0,
  ficaMedicare: 0,
});

const paid = (yearSchedule: PeriodBreakdown[], periods: number) =>
  paidThrough({ yearSchedule, bonusEstimate }, 4_000, periods);
/** The panel in one view; the other two are empty, so a wrong pick shows. */
const show = (
  mode: "projected" | "blended" | "ytd",
  figures: ReturnType<typeof paid>,
) => {
  const none = sumPaid([]);
  const years = { projected: none, blended: none, ytd: none, [mode]: figures };
  render(<AnnualSummary years={years} mode={mode} />);
};

// Four checks: the first two at full Social Security, then none (past the
// base). The per-check figures are the year's average.
const FOUR = [
  row(1, 823.5, 62),
  row(2, 823.5, 62),
  row(3, 885.5, 0),
  row(4, 885.5, 0),
];

describe("AnnualSummary", () => {
  it("Year to date sums the schedule's checks so far, not the average check", () => {
    show("ytd", paid(FOUR, 2));
    expect(screen.getByText("Year to date")).toBeInTheDocument();
    // 2 × 823.50 (the average would give 2 × 854.50 = 1,709.00).
    expect(screen.getByText("$1,647.00")).toBeInTheDocument();
    // 2 × (62 + 14.50)
    expect(screen.getByText("$153.00")).toBeInTheDocument();
    expect(screen.getByText("2 checks at $4,000.00")).toBeInTheDocument();
  });

  it("Projected sums the year's checks", () => {
    show("projected", paid(FOUR, 4));
    expect(screen.getByText("Projected year")).toBeInTheDocument();
    // 2 × 823.50 + 2 × 885.50.
    expect(screen.getByText("$3,418.00")).toBeInTheDocument();
    expect(screen.getByText("4 checks at $4,000.00")).toBeInTheDocument();
  });

  it("a job started this year counts only its own checks", () => {
    const before = [1, 2].map((n) => ({
      ...empty(n),
      beforeStart: true as const,
    }));
    show("projected", paid([...before, ...FOUR.slice(2)], 4));
    // 2 × 1,000 gross and 2 × 885.50 net, not a full year of 4 checks.
    expect(screen.getByText("$2,000.00")).toBeInTheDocument();
    expect(screen.getByText("$1,771.00")).toBeInTheDocument();
    expect(screen.getByText("2 checks at $4,000.00")).toBeInTheDocument();
  });

  it("a job ending this year counts only its checks to its last day", () => {
    const after = [3, 4].map((n) => ({ ...empty(n), afterEnd: true as const }));
    show("projected", paid([...FOUR.slice(0, 2), ...after], 4));
    // 2 × 1,000 gross and 2 × 823.50 net, not checks to Dec 31.
    expect(screen.getByText("$2,000.00")).toBeInTheDocument();
    expect(screen.getByText("$1,647.00")).toBeInTheDocument();
    expect(screen.getByText("2 checks at $4,000.00")).toBeInTheDocument();
  });

  it("Year-end adds up both jobs of a job change, and names each one's checks", () => {
    const second = { ...paid(FOUR, 1), checks: [{ salary: 5_000, count: 1 }] };
    show("blended", sumPaid([paid(FOUR, 2), second]));
    expect(screen.getByText("Year-end estimate")).toBeInTheDocument();
    // 3 × 823.50.
    expect(screen.getByText("$2,470.50")).toBeInTheDocument();
    expect(
      screen.getByText("2 checks at $4,000.00 + 1 check at $5,000.00"),
    ).toBeInTheDocument();
  });
});
