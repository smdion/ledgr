/**
 * checkPaystub — one stub's figures against Ledgr's for the same check
 * (fictional numbers).
 */
import { describe, it, expect } from "vitest";
import {
  checkPaystub,
  ledgrCheckFor,
  type FicaRates,
  type PaystubLedgrCheck,
} from "@/lib/pure/paycheck/paystub-check";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { PERSON_A_PAYCHECK_INPUT } from "../fixtures";

// $4,000 gross, $3,450 federal taxable and $3,850 FICA wages.
const ledgr: PaystubLedgrCheck = {
  gross: 4_000,
  federalTaxableGross: 3_450,
  ficaWages: 3_850,
  federalWithholding: 410,
  netPay: 2_870.47,
  ssStopped: false,
  additionalMedicare: false,
  rates: { socialSecurity: 0.062, medicare: 0.0145 },
};

const finding = (r: ReturnType<typeof checkPaystub>, key: string) =>
  r.findings.find((f) => f.key === key)!;

describe("checkPaystub", () => {
  it("a stub that matches (within $1) says so", () => {
    const r = checkPaystub(ledgr, {
      gross: 4_000,
      federalTaxableWages: 3_450.4,
      socialSecurityWages: 3_850,
      federalWithholding: 412,
      netPay: 2_870,
    });
    expect(r.verdict).toBe("matches");
    expect(r.findings.every((f) => f.status === "match")).toBe(true);
  });

  it("only the figures entered are compared", () => {
    const r = checkPaystub(ledgr, { gross: 4_000 });
    expect(r.findings.map((f) => f.key)).toEqual(["gross"]);
    expect(checkPaystub(ledgr, {}).findings).toEqual([]);
  });

  it("a difference is shown as the two figures, with no cause guessed", () => {
    const r = checkPaystub(ledgr, {
      gross: 4_100,
      federalTaxableWages: 3_600,
      socialSecurityWages: 3_825,
      medicareWages: 3_825,
      federalWithholding: 450,
      netPay: 2_850,
    });
    expect(r.verdict).toBe("off");
    expect(r.findings.map((f) => f.status)).toEqual(Array(6).fill("off"));
    expect(r.findings.filter((f) => f.note !== undefined)).toEqual([]);
  });

  it("works the wages back from the tax when the stub has no wage box", () => {
    // 3,850 × 6.2% = 238.70; a cent of rounding is inside the tolerance.
    expect(
      finding(
        checkPaystub(ledgr, { socialSecurity: 238.71 }),
        "socialSecurityWages",
      ).status,
    ).toBe("match");
    // 150 more in FICA wages = $9.30 more Social Security.
    expect(
      finding(
        checkPaystub(ledgr, { socialSecurity: 248 }),
        "socialSecurityWages",
      ).status,
    ).toBe("off");
  });

  it("skips Social Security once the year's pay is past the wage base", () => {
    const f = finding(
      checkPaystub({ ...ledgr, ssStopped: true }, { socialSecurity: 0 }),
      "socialSecurityWages",
    );
    expect(f.status).toBe("skipped");
  });

  it("skips the Medicare back-solve under Additional Medicare, not the wage box", () => {
    const withAdditional = { ...ledgr, additionalMedicare: true };
    expect(
      finding(checkPaystub(withAdditional, { medicare: 90 }), "medicareWages")
        .status,
    ).toBe("skipped");
    expect(
      finding(
        checkPaystub(withAdditional, { medicareWages: 3_850 }),
        "medicareWages",
      ).status,
    ).toBe("match");
  });

  it("with every typed figure skipped, nothing matched: nothing was compared", () => {
    const r = checkPaystub(
      { ...ledgr, ssStopped: true },
      { socialSecurity: 0 },
    );
    expect(r.verdict).toBe("nothing_compared");
    expect(r.findings[0]!.note).toMatch(/wage base/);
  });

  it("a skipped figure beside compared ones leaves them to decide", () => {
    const stopped = { ...ledgr, ssStopped: true };
    expect(
      checkPaystub(stopped, { socialSecurity: 0, gross: 4_000 }).verdict,
    ).toBe("matches");
    expect(
      checkPaystub(stopped, { socialSecurity: 0, gross: 4_100 }).verdict,
    ).toBe("off");
  });

  it("withholding: a few dollars' band, whatever the taxable wages say", () => {
    const withholding = (federalWithholding: number) =>
      finding(checkPaystub(ledgr, { federalWithholding }), "federalWithholding")
        .status;
    expect(withholding(413)).toBe("match");
    expect(withholding(450)).toBe("off");
  });
});

describe("ledgrCheckFor: Ledgr's figures for one check", () => {
  const rates = (input: typeof PERSON_A_PAYCHECK_INPUT): FicaRates => ({
    socialSecurity: input.taxBrackets.socialSecurityRate,
    medicare: input.taxBrackets.medicareRate,
    socialSecurityWageBase: input.taxBrackets.socialSecurityWageBase,
    medicareWithholdingThreshold: input.taxBrackets.medicareAdditionalThreshold,
    additionalMedicare: input.taxBrackets.medicareAdditionalRate,
  });

  it("net pay takes Additional Medicare once this year's Medicare wages pass the threshold", () => {
    // Fictional high earner: the threshold is crossed partway through the year.
    const input = {
      ...PERSON_A_PAYCHECK_INPUT,
      annualSalary: 520_000,
      bonusPercent: 0,
      bonusOverride: null,
    };
    const pay = calculatePaycheck(input);
    const r = rates(input);
    const first = ledgrCheckFor(pay, r, 1);
    const last = ledgrCheckFor(pay, r, pay.periodsPerYear);
    expect(first.additionalMedicare).toBe(false);
    expect(last.additionalMedicare).toBe(true);
    // A late check's whole Medicare wages are above the threshold: its
    // Medicare is the regular rate plus Additional Medicare.
    const late = pay.yearSchedule[pay.periodsPerYear - 1]!;
    expect(pay.yearSchedule[0]!.ficaMedicare).toBeCloseTo(
      pay.ficaWages * r.medicare,
      1,
    );
    expect(late.ficaMedicare).toBeCloseTo(
      pay.ficaWages * (r.medicare + r.additionalMedicare),
      1,
    );
    expect(last.netPay).toBe(late.netPay);
    // The year's Additional Medicare withheld: the rate on wages above it.
    const withheld =
      pay.yearSchedule.reduce((sum, p) => sum + p.ficaMedicare, 0) -
      pay.ficaWages * pay.periodsPerYear * r.medicare;
    expect(withheld).toBeCloseTo(
      r.additionalMedicare *
        (pay.ficaWages * pay.periodsPerYear - r.medicareWithholdingThreshold),
      0,
    );
  });

  it("a bonus check: the bonus's own figures, the flat rate on its taxable wages", () => {
    const input = {
      ...PERSON_A_PAYCHECK_INPUT,
      bonusOverride: 10_000,
      contributionAccounts: [
        ...PERSON_A_PAYCHECK_INPUT.contributionAccounts,
        {
          name: "Traditional 401k",
          annualContribution: 6_000,
          perPeriodContribution: 230.77,
          rateOfGross: 0.05,
          taxTreatment: "pre_tax" as const,
          isPayrollDeducted: true,
          fromBonus: true,
          ficaExemptAnnualCap: null,
          group: "retirement",
          employerMatch: 0,
          employerMatchTaxTreatment: "pre_tax" as const,
          employerMatchOnBonus: 0,
        },
      ],
    };
    const pay = calculatePaycheck(input);
    const check = ledgrCheckFor(pay, rates(input), 5, "bonus");
    expect(check.gross).toBe(10_000);
    // 5% pre-tax 401(k) from the bonus: taxable 9,500; 22% of that.
    expect(check.federalTaxableGross).toBeCloseTo(9_500, 2);
    expect(check.federalWithholding).toBeCloseTo(
      9_500 * input.supplementalTaxRate,
      2,
    );
    const f = checkPaystub(check, {
      gross: 10_000,
      federalTaxableWages: 9_500,
      federalWithholding: check.federalWithholding,
      netPay: check.netPay,
    });
    expect(f.verdict).toBe("matches");
  });

  it("a mid-year bonus check uses its own place in the year (Social Security room, Additional Medicare)", () => {
    // Fictional high earner, bonus in March: the wage base isn't used up
    // by then, so the bonus check still pays Social Security.
    const input = {
      ...PERSON_A_PAYCHECK_INPUT,
      annualSalary: 400_000,
      bonusOverride: 20_000,
      bonusMonth: 3,
      bonusDayOfMonth: 15,
    };
    const pay = calculatePaycheck(input);
    const check = ledgrCheckFor(pay, rates(input), 1, "bonus");
    expect(pay.bonusPeriod).not.toBeNull();
    expect(check.ssStopped).toBe(false);
    const period = pay.yearSchedule[pay.bonusPeriod! - 1]!;
    expect(check.netPay).toBeCloseTo(
      pay.bonusEstimate.bonusGross -
        period.bonusWithholding -
        period.bonusFica -
        pay.bonusEstimate.bonusContributions,
      2,
    );
  });
});
