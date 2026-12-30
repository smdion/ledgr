/**
 * 2027 tax figures as published, hand-keyed from each document (read
 * 2026-11-09), never from `tax-data/us-federal/2027.json`. Checked by
 * `tests/tax-data/irs-published.test.ts`.
 *
 * - RP26: Rev. Proc. 2026-35 § 3 (2027 items), final text in Internal
 *   Revenue Bulletin 2026-48 (Nov 23, 2026), starting at p. 988,
 *   https://www.irs.gov/irb/2026-48_IRB#REV-PROC-2026-35 (PDF:
 *   https://www.irs.gov/pub/irs-irbs/irb26-48.pdf). Pages are the
 *   bulletin's printed page numbers (988-994), checked against the PDF.
 * - CMS27: CMS fact sheet, 2027 Medicare Parts A & B Premiums and
 *   Deductibles (Nov 17, 2026; read 2026-11-17), https://www.cms.gov/newsroom/fact-sheets/2027-medicare-parts-b-premiums-deductibles
 * - HHS26: 2026 HHS Poverty Guidelines, 91 FR 1797 (Jan 15, 2026),
 *   https://www.govinfo.gov/content/pkg/FR-2026-01-15/pdf/2026-00755.pdf
 * - T27: Pub 15-T (2027), final (read 2026-12-24),
 *   https://www.irs.gov/publications/p15t, section 1, "2027 Percentage
 *   Method Tables for Automated Payroll Systems". It rounds thresholds
 *   to whole dollars and bases to cents.
 * - `limits`: Notice 2026-66,
 *   https://www.irs.gov/pub/irs-drop/n-26-66.pdf; Rev. Proc. 2026-24,
 *   https://www.irs.gov/pub/irs-drop/rp-26-24.pdf; Pub 15 (2027),
 *   https://www.irs.gov/publications/p15;
 *   the statute or regulation for the amounts the law fixes.
 */
import type { PublishedYear } from "./types";

export const PUBLISHED_2027: PublishedYear = {
  year: 2027,

  rateSchedule: {
    Single: {
      cite: "Rev. Proc. 2026-35 § 3.01 Table 3 (Unmarried Individuals), p. 991",
      value: [
        { over: 0, baseTax: 0, rate: 0.1 },
        { over: 12_800, baseTax: 1_280, rate: 0.12 },
        { over: 52_025, baseTax: 5_987, rate: 0.22 },
        { over: 109_125, baseTax: 18_549, rate: 0.24 },
        { over: 208_325, baseTax: 42_357, rate: 0.32 },
        { over: 264_550, baseTax: 60_349, rate: 0.35 },
        { over: 661_375, baseTax: 199_237.75, rate: 0.37 },
      ],
    },
    MFJ: {
      cite: "Rev. Proc. 2026-35 § 3.01 Table 1 (Married Individuals Filing Joint Returns and Surviving Spouses), p. 990",
      value: [
        { over: 0, baseTax: 0, rate: 0.1 },
        { over: 25_600, baseTax: 2_560, rate: 0.12 },
        { over: 104_050, baseTax: 11_974, rate: 0.22 },
        { over: 218_250, baseTax: 37_098, rate: 0.24 },
        { over: 416_650, baseTax: 84_714, rate: 0.32 },
        { over: 529_100, baseTax: 120_698, rate: 0.35 },
        { over: 793_650, baseTax: 213_290.5, rate: 0.37 },
      ],
    },
    HOH: {
      cite: "Rev. Proc. 2026-35 § 3.01 Table 2 (Heads of Households), p. 990",
      value: [
        { over: 0, baseTax: 0, rate: 0.1 },
        { over: 18_250, baseTax: 1_825, rate: 0.12 },
        { over: 69_650, baseTax: 7_993, rate: 0.22 },
        { over: 109_100, baseTax: 16_672, rate: 0.24 },
        { over: 208_300, baseTax: 40_480, rate: 0.32 },
        { over: 264_550, baseTax: 58_480, rate: 0.35 },
        { over: 661_350, baseTax: 197_360, rate: 0.37 },
      ],
    },
  },

  standardDeduction: {
    Single: {
      value: 16_600,
      cite: "Rev. Proc. 2026-35 § 3.15(1) (Unmarried Individuals), p. 993",
    },
    MFJ: {
      value: 33_200,
      cite: "Rev. Proc. 2026-35 § 3.15(1) (Married Individuals Filing Joint Returns and Surviving Spouses), p. 993",
    },
    HOH: {
      value: 24_925,
      cite: "Rev. Proc. 2026-35 § 3.15(1) (Heads of Households), p. 993",
    },
  },

  agedOrBlind: {
    married: { value: 1_700, cite: "Rev. Proc. 2026-35 § 3.15(3), p. 994" },
    unmarried: {
      value: 2_100,
      cite: "Rev. Proc. 2026-35 § 3.15(3) (unmarried and not a surviving spouse), p. 994",
    },
  },

  ltcg: {
    Single: {
      value: { zeroRateTop: 51_050, fifteenRateTop: 563_200 },
      cite: "Rev. Proc. 2026-35 § 3.03 (All Other Individuals), p. 992",
    },
    MFJ: {
      value: { zeroRateTop: 102_100, fifteenRateTop: 633_600 },
      cite: "Rev. Proc. 2026-35 § 3.03 (Married Individuals Filing Joint Returns and Surviving Spouse), p. 992",
    },
    HOH: {
      value: { zeroRateTop: 68_350, fifteenRateTop: 598_400 },
      cite: "Rev. Proc. 2026-35 § 3.03 (Heads of Households), p. 992",
    },
  },

  // Columns A, C, D of each annual schedule as printed in T27 § 1,
  // "2027 Percentage Method Tables for Automated Payroll Systems".
  withholding: {
    Single: {
      standard: {
        cite: "Pub 15-T (2027) § 1, Percentage Method Tables for Automated Payroll Systems, STANDARD, Single or Married Filing Separately",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 8_000, tentative: 0, rate: 0.1 },
          { atLeast: 20_800, tentative: 1_280, rate: 0.12 },
          { atLeast: 60_025, tentative: 5_987, rate: 0.22 },
          { atLeast: 117_125, tentative: 18_549, rate: 0.24 },
          { atLeast: 216_325, tentative: 42_357, rate: 0.32 },
          { atLeast: 272_550, tentative: 60_349, rate: 0.35 },
          { atLeast: 669_375, tentative: 199_237.75, rate: 0.37 },
        ],
      },
      checkbox: {
        cite: "Pub 15-T (2027) § 1, Percentage Method Tables for Automated Payroll Systems, Form W-4 Step 2 Checkbox, Single or Married Filing Separately",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 8_300, tentative: 0, rate: 0.1 },
          { atLeast: 14_700, tentative: 640, rate: 0.12 },
          { atLeast: 34_313, tentative: 2_993.5, rate: 0.22 },
          { atLeast: 62_863, tentative: 9_274.5, rate: 0.24 },
          { atLeast: 112_463, tentative: 21_178.5, rate: 0.32 },
          { atLeast: 140_575, tentative: 30_174.5, rate: 0.35 },
          { atLeast: 338_988, tentative: 99_618.88, rate: 0.37 },
        ],
      },
    },
    MFJ: {
      standard: {
        cite: "Pub 15-T (2027) § 1, Percentage Method Tables for Automated Payroll Systems, STANDARD, Married Filing Jointly",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 20_300, tentative: 0, rate: 0.1 },
          { atLeast: 45_900, tentative: 2_560, rate: 0.12 },
          { atLeast: 124_350, tentative: 11_974, rate: 0.22 },
          { atLeast: 238_550, tentative: 37_098, rate: 0.24 },
          { atLeast: 436_950, tentative: 84_714, rate: 0.32 },
          { atLeast: 549_400, tentative: 120_698, rate: 0.35 },
          { atLeast: 813_950, tentative: 213_290.5, rate: 0.37 },
        ],
      },
      checkbox: {
        cite: "Pub 15-T (2027) § 1, Percentage Method Tables for Automated Payroll Systems, Form W-4 Step 2 Checkbox, Married Filing Jointly",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 16_600, tentative: 0, rate: 0.1 },
          { atLeast: 29_400, tentative: 1_280, rate: 0.12 },
          { atLeast: 68_625, tentative: 5_987, rate: 0.22 },
          { atLeast: 125_725, tentative: 18_549, rate: 0.24 },
          { atLeast: 224_925, tentative: 42_357, rate: 0.32 },
          { atLeast: 281_150, tentative: 60_349, rate: 0.35 },
          { atLeast: 413_425, tentative: 106_645.25, rate: 0.37 },
        ],
      },
    },
    HOH: {
      standard: {
        cite: "Pub 15-T (2027) § 1, Percentage Method Tables for Automated Payroll Systems, STANDARD, Head of Household",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 16_325, tentative: 0, rate: 0.1 },
          { atLeast: 34_575, tentative: 1_825, rate: 0.12 },
          { atLeast: 85_975, tentative: 7_993, rate: 0.22 },
          { atLeast: 125_425, tentative: 16_672, rate: 0.24 },
          { atLeast: 224_625, tentative: 40_480, rate: 0.32 },
          { atLeast: 280_875, tentative: 58_480, rate: 0.35 },
          { atLeast: 677_675, tentative: 197_360, rate: 0.37 },
        ],
      },
      checkbox: {
        cite: "Pub 15-T (2027) § 1, Percentage Method Tables for Automated Payroll Systems, Form W-4 Step 2 Checkbox, Head of Household",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 12_463, tentative: 0, rate: 0.1 },
          { atLeast: 21_588, tentative: 912.5, rate: 0.12 },
          { atLeast: 47_288, tentative: 3_996.5, rate: 0.22 },
          { atLeast: 67_013, tentative: 8_336, rate: 0.24 },
          { atLeast: 116_613, tentative: 20_240, rate: 0.32 },
          { atLeast: 144_738, tentative: 29_240, rate: 0.35 },
          { atLeast: 343_138, tentative: 98_680, rate: 0.37 },
        ],
      },
    },
  },
  // CMS fact sheet "2027 Medicare Parts A & B Premiums and Deductibles"
  // (Nov 17, 2026; 2025 MAGI). Part B from its "Full Part B Coverage"
  // table, Part D from its Part D table; each tier's MAGI is the lower
  // edge printed ("greater than", "greater than or equal to" at the top).
  irmaa: {
    individual: {
      cite: "CMS, 2027 Medicare Parts A & B Premiums and Deductibles (Nov 17, 2026), Part B (Full Part B Coverage) and Part D IRMAA tables, individual tax returns",
      value: [
        { over: 112_000, partB: 83.7, partD: 15.4 },
        { over: 141_000, partB: 209.4, partD: 39.7 },
        { over: 177_000, partB: 335.0, partD: 64.0 },
        { over: 212_000, partB: 460.6, partD: 88.3 },
        { over: 500_000, partB: 502.4, partD: 96.4 },
      ],
    },
    joint: {
      cite: "CMS, 2027 Medicare Parts A & B Premiums and Deductibles (Nov 17, 2026), Part B (Full Part B Coverage) and Part D IRMAA tables, joint tax returns",
      value: [
        { over: 224_000, partB: 83.7, partD: 15.4 },
        { over: 282_000, partB: 209.4, partD: 39.7 },
        { over: 354_000, partB: 335.0, partD: 64.0 },
        { over: 424_000, partB: 460.6, partD: 88.3 },
        { over: 750_000, partB: 502.4, partD: 96.4 },
      ],
    },
  },

  // 2027 coverage uses the guidelines HHS published in 2026.
  fpl: {
    cite: "HHS, Annual Update of the HHS Poverty Guidelines, 91 FR 1797 (Jan 15, 2026), 2026 guidelines for the 48 contiguous states and DC, p. 1798",
    value: {
      1: 15_960,
      2: 21_640,
      3: 27_320,
      4: 33_000,
      5: 38_680,
      6: 44_360,
      7: 50_040,
      8: 55_720,
    },
  },

  limits: {
    "401k_employee_limit": {
      value: 25_500,
      cite: "Notice 2026-66, § 402(g)(1) elective deferrals, p. 1",
    },
    "401k_catchup_limit": {
      value: 8_500,
      cite: "Notice 2026-66, § 414(v)(2)(B)(i) catch-up, age 50 or over, p. 1",
    },
    "401k_super_catchup_limit": {
      value: 11_750,
      cite: "Notice 2026-66, § 414(v)(2)(E)(i) catch-up, age 60 to 63, pp. 1-2",
    },
    "401k_total_additions_limit": {
      value: 75_000,
      cite: "Notice 2026-66, § 415(c)(1)(A) defined contribution limit, p. 1",
    },
    "401k_compensation_limit": {
      value: 375_000,
      cite: "Notice 2026-66, § 401(a)(17) annual compensation limit, p. 2",
    },
    ira_limit: {
      value: 7_500,
      cite: "Notice 2026-66, § 219(b)(5)(A) deductible amount, p. 3",
    },
    ira_catchup_limit: {
      value: 1_100,
      cite: "Notice 2026-66, § 219(b)(5)(B)(ii) age 50 or over, p. 3",
    },
    roth_ira_phaseout_start_single: {
      value: 158_000,
      cite: "Notice 2026-66, § 408A(c)(3)(A) range for singles and heads of household, p. 4",
    },
    roth_ira_phaseout_end_single: {
      value: 173_000,
      cite: "Notice 2026-66, § 408A(c)(3)(A) range for singles and heads of household, p. 4",
    },
    roth_ira_phaseout_start_hoh: {
      value: 158_000,
      cite: "Notice 2026-66, § 408A(c)(3)(A) range for singles and heads of household, p. 4",
    },
    roth_ira_phaseout_end_hoh: {
      value: 173_000,
      cite: "Notice 2026-66, § 408A(c)(3)(A) range for singles and heads of household, p. 4",
    },
    roth_ira_phaseout_start_mfj: {
      value: 250_000,
      cite: "Notice 2026-66, § 408A(c)(3)(A) range for married couples filing jointly, p. 4",
    },
    roth_ira_phaseout_end_mfj: {
      value: 260_000,
      cite: "Notice 2026-66, § 408A(c)(3)(A) range for married couples filing jointly, p. 4",
    },
    ira_deduction_phaseout_start_single: {
      value: 83_000,
      cite: "Notice 2026-66, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_end_single: {
      value: 93_000,
      cite: "Notice 2026-66, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_start_hoh: {
      value: 83_000,
      cite: "Notice 2026-66, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_end_hoh: {
      value: 93_000,
      cite: "Notice 2026-66, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_start_mfj: {
      value: 133_000,
      cite: "Notice 2026-66, § 219(g)(2)(A) range for married couples filing jointly, contributor an active participant, p. 4",
    },
    ira_deduction_phaseout_end_mfj: {
      value: 153_000,
      cite: "Notice 2026-66, § 219(g)(2)(A) range for married couples filing jointly, contributor an active participant, p. 4",
    },
    qcd_annual_limit: {
      value: 114_000,
      cite: "Notice 2026-66, § 408(d)(8)(A) qualified charitable distributions, p. 5",
    },
    hsa_individual_limit: {
      value: 4_500,
      cite: "Rev. Proc. 2026-24 § 3.01(1), self-only coverage, p. 2",
    },
    hsa_family_limit: {
      value: 9_000,
      cite: "Rev. Proc. 2026-24 § 3.01(1), family coverage, p. 2",
    },
    hsa_catchup_limit: {
      value: 1_000,
      cite: "IRC § 223(b)(3)(B), age 55 or over; not indexed",
    },
    hdhp_min_deductible_self: {
      value: 1_750,
      cite: "Rev. Proc. 2026-24 § 3.01(3), self-only minimum deductible, p. 2",
    },
    hdhp_min_deductible_family: {
      value: 3_500,
      cite: "Rev. Proc. 2026-24 § 3.01(3), family minimum deductible, p. 2",
    },
    ss_wage_base: {
      value: 192_300,
      cite: "Pub 15 (2027), What's New, Social security and Medicare tax for 2027",
    },
    fica_ss_rate: {
      value: 0.062,
      cite: "IRC § 3101(a), employee old-age, survivors and disability insurance tax",
    },
    fica_medicare_rate: {
      value: 0.0145,
      cite: "IRC § 3101(b)(1), employee hospital insurance tax",
    },
    fica_medicare_surtax_rate: {
      value: 0.009,
      cite: "IRC § 3101(b)(2), Additional Medicare Tax",
    },
    fica_medicare_surtax_threshold: {
      value: 200_000,
      cite: "IRC § 3102(f)(1), employer withholds on wages over $200,000",
    },
    fica_medicare_surtax_liability_single: {
      value: 200_000,
      cite: "IRC § 3101(b)(2)(C), any other case",
    },
    fica_medicare_surtax_liability_hoh: {
      value: 200_000,
      cite: "IRC § 3101(b)(2)(C), any other case",
    },
    fica_medicare_surtax_liability_mfj: {
      value: 250_000,
      cite: "IRC § 3101(b)(2)(A), joint return",
    },
    supplemental_tax_rate: {
      value: 0.22,
      cite: "Treas. Reg. § 31.3402(g)-1(a)(7)(iii)(F) at the IRC § 1(j)(2) rates; Pub 15 (2027) § 7",
    },
    supplemental_mandatory_rate: {
      value: 0.37,
      cite: "Treas. Reg. § 31.3402(g)-1(a)(2), the highest IRC § 1(j)(2) rate; Pub 15 (2027) § 7",
    },
    supplemental_mandatory_threshold: {
      value: 1_000_000,
      cite: "Treas. Reg. § 31.3402(g)-1(a)(2); not indexed",
    },
    obbba_senior_deduction_per_person: {
      value: 6_000,
      cite: "P.L. 119-21 § 70103, IRC § 151(d)(5)(C)(i)",
    },
    obbba_senior_deduction_phaseout_rate: {
      value: 0.06,
      cite: "P.L. 119-21 § 70103, IRC § 151(d)(5)(C)(ii)",
    },
    obbba_senior_deduction_phaseout_start_unmarried: {
      value: 75_000,
      cite: "P.L. 119-21 § 70103, IRC § 151(d)(5)(C)(ii)",
    },
    obbba_senior_deduction_phaseout_start_mfj: {
      value: 150_000,
      cite: "P.L. 119-21 § 70103, IRC § 151(d)(5)(C)(ii), joint return",
    },
    obbba_senior_deduction_sunset_year: {
      value: 2_028,
      cite: "P.L. 119-21 § 70103, IRC § 151(d)(5)(C): taxable years 2025 through 2028",
    },
    child_tax_credit_per_child: {
      value: 2_300,
      cite: "Rev. Proc. 2026-35 § 3.05(1), p. 992; Form W-4 (2027) Step 3(a) prints the same amount",
    },
    child_tax_credit_phaseout_start_mfj: {
      value: 400_000,
      cite: "IRC § 24(h)(3), joint return",
    },
    child_tax_credit_phaseout_start_other: {
      value: 200_000,
      cite: "IRC § 24(h)(3), any other case",
    },
    child_tax_credit_phaseout_per_1000: {
      value: 50,
      cite: "IRC § 24(b)(1): $50 for each $1,000 (or fraction thereof) over the threshold",
    },
  },
};
