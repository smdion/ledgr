import { describe, it, expect } from "vitest";
import { calculateContributions } from "@/lib/pure/contributions/contribution-totals";
import {
  PERSON_A_CONTRIBUTIONS,
  PERSON_B_CONTRIBUTIONS,
  AS_OF_DATE,
} from "../fixtures";
import type { ContributionAccountInput } from "@/lib/pure/paycheck/paycheck.types";
import type { ContributionInput } from "@/lib/pure/contributions/contribution.types";

describe("calculateContributions", () => {
  describe("Person A contributions", () => {
    const input: ContributionInput = {
      contributionAccounts: PERSON_A_CONTRIBUTIONS,
      limits: {},
      asOfDate: AS_OF_DATE,
    };
    const result = calculateContributions(input);

    it("computes total annual contributions including employer match", () => {
      // Roth 401k: 12000 + 3600 match = 15600
      // Roth IRA: 6500 + 0 = 6500
      // Brokerage: 2600 + 0 = 2600
      // Total = 24700
      expect(result.totalAnnualContributions).toBeCloseTo(24700, 2);
    });
  });

  describe("Person B contributions", () => {
    const input: ContributionInput = {
      contributionAccounts: PERSON_B_CONTRIBUTIONS,
      limits: {},
      asOfDate: AS_OF_DATE,
    };
    const result = calculateContributions(input);

    it("includes employer match in the total, and leaves it out of the employee total", () => {
      // Trad 401k (13200 + 4400) + Roth 401k (6600) + Roth IRA (6500)
      // + HSA (5200 + 750) + ESPP (8800) = 45450; without match 40300.
      expect(result.totalAnnualContributions).toBeCloseTo(45450, 2);
      expect(result.totalEmployeeOnly).toBeCloseTo(40300, 2);
    });
  });

  // ---------------------------------------------------------------------------
  // Household totals, locked to invented test values
  // Uses synthetic salaries: Person A $120,000, Person B $110,000
  // ---------------------------------------------------------------------------
  describe("household totals", () => {
    const PERSON_A_SALARY = 120000;
    const PERSON_B_SALARY = 110000;

    // Person A: Roth 401k 10% (50% match up to 6%), Roth IRA $250/period, Brokerage $100/period
    const personAAccounts: ContributionAccountInput[] = [
      {
        name: "Roth 401k",
        annualContribution: PERSON_A_SALARY * 0.1, // 12,000
        perPeriodContribution: (PERSON_A_SALARY * 0.1) / 26,
        rateOfGross: 0.1,
        taxTreatment: "tax_free",
        isPayrollDeducted: true,
        fromBonus: false,
        ficaExemptAnnualCap: null,
        group: "retirement",
        employerMatch: PERSON_A_SALARY * 0.06 * 0.5, // 50% match capped at 6% = 3,600
        employerMatchTaxTreatment: "pre_tax",
        employerMatchOnBonus: 0,
      },
      {
        name: "Roth IRA",
        annualContribution: 250 * 26, // 6,500
        perPeriodContribution: 250,
        rateOfGross: null,
        taxTreatment: "tax_free",
        isPayrollDeducted: false,
        fromBonus: false,
        ficaExemptAnnualCap: null,
        group: "retirement",
        employerMatch: 0,
        employerMatchTaxTreatment: "pre_tax",
        employerMatchOnBonus: 0,
      },
      {
        name: "LT Brokerage",
        annualContribution: 100 * 26, // 2,600
        perPeriodContribution: 100,
        rateOfGross: null,
        taxTreatment: "after_tax",
        isPayrollDeducted: false,
        fromBonus: false,
        ficaExemptAnnualCap: null,
        group: "taxable",
        employerMatch: 0,
        employerMatchTaxTreatment: "pre_tax",
        employerMatchOnBonus: 0,
      },
    ];

    // Person B: Trad 401k 12% (100% match up to 4%), Roth 401k 6%, Roth IRA $250/period,
    //         HSA $200/period ($750/yr employer), ESPP 8% (10% discount as match)
    const personBAccounts: ContributionAccountInput[] = [
      {
        name: "Traditional 401k",
        annualContribution: PERSON_B_SALARY * 0.12, // 13,200
        perPeriodContribution: (PERSON_B_SALARY * 0.12) / 26,
        rateOfGross: 0.12,
        taxTreatment: "pre_tax",
        isPayrollDeducted: true,
        fromBonus: false,
        ficaExemptAnnualCap: null,
        group: "retirement",
        employerMatch: PERSON_B_SALARY * 0.04, // 100% match up to 4% = 4,400
        employerMatchTaxTreatment: "pre_tax",
        employerMatchOnBonus: 0,
      },
      {
        name: "Roth 401k",
        annualContribution: PERSON_B_SALARY * 0.06, // 6,600
        perPeriodContribution: (PERSON_B_SALARY * 0.06) / 26,
        rateOfGross: 0.06,
        taxTreatment: "tax_free",
        isPayrollDeducted: true,
        fromBonus: false,
        ficaExemptAnnualCap: null,
        group: "retirement",
        employerMatch: 0,
        employerMatchTaxTreatment: "pre_tax",
        employerMatchOnBonus: 0,
      },
      {
        name: "Roth IRA",
        annualContribution: 250 * 26, // 6,500
        perPeriodContribution: 250,
        rateOfGross: null,
        taxTreatment: "tax_free",
        isPayrollDeducted: false,
        fromBonus: false,
        ficaExemptAnnualCap: null,
        group: "retirement",
        employerMatch: 0,
        employerMatchTaxTreatment: "pre_tax",
        employerMatchOnBonus: 0,
      },
      {
        name: "HSA",
        annualContribution: 200 * 26, // 5,200
        perPeriodContribution: 200,
        rateOfGross: null,
        taxTreatment: "hsa",
        isPayrollDeducted: true,
        fromBonus: false,
        ficaExemptAnnualCap: null, // no FICA-exempt cap set: stays in FICA wages
        group: "hsa",
        employerMatch: 750, // $750/yr employer contribution
        employerMatchTaxTreatment: "pre_tax",
        employerMatchOnBonus: 0,
      },
      {
        name: "ESPP",
        annualContribution: PERSON_B_SALARY * 0.08, // 8,800
        perPeriodContribution: (PERSON_B_SALARY * 0.08) / 26,
        rateOfGross: 0.08,
        taxTreatment: "after_tax",
        isPayrollDeducted: true,
        fromBonus: false,
        ficaExemptAnnualCap: null,
        group: "taxable",
        employerMatch: PERSON_B_SALARY * 0.08 * 0.1, // 10% discount = 880
        employerMatchTaxTreatment: "pre_tax",
        employerMatchOnBonus: 0,
      },
    ];

    const personAResult = calculateContributions({
      contributionAccounts: personAAccounts,
      limits: {},
      asOfDate: AS_OF_DATE,
    });

    const personBResult = calculateContributions({
      contributionAccounts: personBAccounts,
      limits: {},
      asOfDate: AS_OF_DATE,
    });

    const householdEmployeeOnly =
      personAResult.totalEmployeeOnly + personBResult.totalEmployeeOnly;
    const householdWithMatch =
      personAResult.totalAnnualContributions +
      personBResult.totalAnnualContributions;
    const esppDiscount = PERSON_B_SALARY * 0.08 * 0.1; // 880

    it("household employee-only contributions", () => {
      // Person A: 12,000 + 6,500 + 2,600 = 21,100
      // Person B: 13,200 + 6,600 + 6,500 + 5,200 + 8,800 = 40,300
      // Total: 61,400
      expect(householdEmployeeOnly).toBeCloseTo(61400, 2);
    });

    it("household total with match", () => {
      // Employee (61,400) + match (3,600 + 4,400 + 750 + 880 = 9,630) = 71,030
      expect(householdWithMatch).toBeCloseTo(71030, 2);
    });

    it("ESPP discount is modeled as employer match", () => {
      expect(esppDiscount).toBeCloseTo(880, 2);
      // Total minus the ESPP discount: what the household itself puts in, plus true match
      const withoutEsppDiscount = householdWithMatch - esppDiscount;
      expect(withoutEsppDiscount).toBeCloseTo(70150, 2);
    });
  });

  describe("edge cases", () => {
    it("handles no contributions", () => {
      const result = calculateContributions({
        contributionAccounts: [],
        limits: {},
        asOfDate: AS_OF_DATE,
      });
      expect(result.totalAnnualContributions).toBe(0);
      expect(result.accounts).toHaveLength(0);
    });
  });
});
