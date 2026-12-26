import { describe, expect, it } from "vitest";
import { buildPayrollBreakdown } from "@/components/budget/helpers";
import { deductionLine } from "@/lib/pure/paycheck/paycheck-lines";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import {
  PERSON_A_PAYCHECK_INPUT,
  PERSON_B_PAYCHECK_INPUT,
} from "../pure/fixtures";

/** A regular check: its lines as Paycheck shows them, and the take-home Paycheck states. */
const check = (netPay: number, periodsPerYear = 26) => ({
  periodsPerYear,
  gross: 2500,
  federalWithholding: 300,
  ficaSS: 155,
  ficaMedicare: 36.25,
  preTaxDeductions: [{ name: "Pre-tax plan", amount: 250 }],
  // The lines net to 1,694.21; the take-home Paycheck states is the authority.
  postTaxDeductions: [{ name: "After-tax plan", amount: 64.54 }],
  netPay,
});

describe("buildPayrollBreakdown: take-home is the paycheck's net pay", () => {
  it("reads Paycheck's net pay × the budget's checks a month, never re-nets the lines", () => {
    // Hand-worked: 1,694.20 × 2 checks a month = 3,388.40 (re-netting the lines reads 3,388.42).
    const payroll = buildPayrollBreakdown([
      {
        paycheck: check(1694.2),
        job: { id: 1 },
        person: { name: "Earner A" },
        budgetPerMonth: 2,
      },
    ]);
    expect(payroll?.netMonthly).toBeCloseTo(3388.4, 2);
    expect(payroll?.takeHomeLines).toEqual([]);
  });

  it("gives each earner their own net pay at their own checks a month", () => {
    // Hand-worked: A 1,694.20 × 2 = 3,388.40; B 3,000.00 × 12 / 12 = 3,000.00; together 6,388.40.
    const payroll = buildPayrollBreakdown([
      {
        paycheck: check(1694.2),
        job: { id: 1 },
        person: { name: "Earner A" },
        budgetPerMonth: 2,
      },
      {
        paycheck: check(3000, 12),
        job: { id: 2 },
        person: { name: "Earner B" },
      },
    ]);
    expect(payroll?.netMonthly).toBeCloseTo(6388.4, 2);
    expect(payroll?.takeHomeLines.map((l) => l.name)).toEqual([
      "Earner A",
      "Earner B",
    ]);
    expect(payroll?.takeHomeLines[0]!.monthly).toBeCloseTo(3388.4, 2);
    expect(payroll?.takeHomeLines[1]!.monthly).toBeCloseTo(3000, 2);
  });

  it("shows lines that foot to the take-home, for two earners off the paycheck calculator", () => {
    // A deduction typed past the cent, a budget setting of 2 checks a month, and the year's paydays / 12.
    const a = calculatePaycheck({
      ...PERSON_A_PAYCHECK_INPUT,
      deductions: [
        ...PERSON_A_PAYCHECK_INPUT.deductions,
        deductionLine(
          { deductionName: "Made-up plan", isPretax: true, ficaExempt: true },
          12.345,
        ),
      ],
    });
    const b = calculatePaycheck(PERSON_B_PAYCHECK_INPUT);
    const payroll = buildPayrollBreakdown([
      {
        paycheck: a,
        job: { id: 1 },
        person: { name: "Earner A" },
        budgetPerMonth: 2,
      },
      { paycheck: b, job: { id: 2 }, person: { name: "Earner B" } },
    ])!;
    const bChecks = b.periodsPerYear / 12;
    expect(payroll.netMonthly).toBeCloseTo(
      a.netPay * 2 + b.netPay * bChecks,
      2,
    );
    expect(
      payroll.grossMonthly -
        payroll.totalTaxes -
        payroll.totalPreTax -
        payroll.totalPostTax,
    ).toBeCloseTo(payroll.netMonthly, 2);
    const lines = payroll.takeHomeLines.reduce((s, l) => s + l.monthly, 0);
    expect(lines).toBeCloseTo(payroll.netMonthly, 2);
  });

  it("is absent when no one has both a job and a paycheck", () => {
    expect(
      buildPayrollBreakdown([
        { paycheck: check(1694.2), job: null, person: { name: "Earner A" } },
      ]),
    ).toBeNull();
  });
});
