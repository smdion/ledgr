import { describe, expect, it } from "vitest";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { checkNet, yearTotals } from "@/lib/pure/paycheck/year-totals";
import { deductionLine } from "@/lib/pure/paycheck/paycheck-lines";
import { roundToCents } from "@/lib/utils/math";
import { PERSON_A_PAYCHECK_INPUT } from "../fixtures";

describe("yearTotals", () => {
  const r = calculatePaycheck({
    ...PERSON_A_PAYCHECK_INPUT,
    annualSalary: 300_000,
    bonusOverride: 20_000,
    bonusMonth: 3,
    bonusDayOfMonth: 15,
  });
  const rows = r.yearSchedule;
  const sum = (from: number, to: number, pick: (i: number) => number) => {
    let s = 0;
    for (let i = from; i <= to; i++) s += pick(i - 1);
    return Math.round(s * 100) / 100;
  };

  it("sums checks first through last, inclusive, each line on its own", () => {
    const t = yearTotals(rows, 3, 20);
    expect(t.net).toBe(sum(3, 20, (i) => rows[i]!.netPay));
    expect(t.fica).toBe(
      sum(3, 20, (i) => rows[i]!.ficaSS + rows[i]!.ficaMedicare),
    );
    expect(t.federal).toBe(sum(3, 20, (i) => rows[i]!.federalWithholding));
    expect(t.gross).toBe(sum(3, 20, (i) => rows[i]!.gross));
  });

  it("keeps the bonus check's own lines apart from regular pay", () => {
    const bonusRow = rows.findIndex((p) => p.bonusGross > 0) + 1;
    expect(bonusRow).toBeGreaterThan(0);
    const t = yearTotals(rows, bonusRow, bonusRow);
    expect(t.bonusGross).toBe(20_000);
    expect(t.bonusFederal).toBe(rows[bonusRow - 1]!.bonusWithholding);
    expect(t.gross).toBe(rows[bonusRow - 1]!.gross);
    expect(yearTotals(rows, 1, bonusRow - 1).bonusGross).toBe(0);
  });

  it("an empty range (none paid yet) is all zeros", () => {
    const t = yearTotals(rows, 1, 0);
    expect(Object.values(t).every((v) => v === 0)).toBe(true);
  });
});

describe("checkNet", () => {
  // 2,000 - 100.00 - 150.00 - 124.00 - 29.00 - 50.00 = 1,547.00. Netting the
  // unrounded lines (1,546.986) then rounding gives 1,546.99.
  it("subtracts each line to the cent, as shown", () => {
    const lines = {
      gross: 2000,
      preTax: 100.004,
      federal: 150.004,
      ficaSS: 124.002,
      ficaMedicare: 29.004,
      postTax: 50.0,
    };
    expect(checkNet(lines)).toBe(1547);
  });

  // A deduction typed past the cent shows to the cent, and take-home foots to it.
  it("per-check take-home and every schedule row foot to their lines", () => {
    const pc = calculatePaycheck({
      ...PERSON_A_PAYCHECK_INPUT,
      deductions: [
        ...PERSON_A_PAYCHECK_INPUT.deductions,
        deductionLine(
          { deductionName: "Made-up plan", isPretax: true, ficaExempt: true },
          12.345,
        ),
      ],
    });
    const foot = (gross: number, lines: number[]) =>
      roundToCents(gross - lines.reduce((s, l) => s + l, 0));
    const shown = [...pc.preTaxDeductions, ...pc.postTaxDeductions];
    expect(shown.every((d) => d.amount === roundToCents(d.amount))).toBe(true);
    expect(pc.netPay).toBe(
      foot(pc.gross, [
        ...shown.map((d) => d.amount),
        pc.federalWithholding,
        pc.ficaSS,
        pc.ficaMedicare,
      ]),
    );
    for (const row of pc.yearSchedule.filter((r) => r.gross > 0)) {
      expect(row.netPay).toBe(
        foot(row.gross, [
          row.preTaxDeductions,
          row.federalWithholding,
          row.ficaSS,
          row.ficaMedicare,
          row.postTaxDeductions,
        ]),
      );
    }
  });
});
