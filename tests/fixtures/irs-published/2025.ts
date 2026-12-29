/**
 * 2025 tax figures as published, hand-keyed from each document (read
 * 2026-11-03), never from `tax-data/us-federal/2025.json`. Checked by
 * `tests/tax-data/irs-published.test.ts`.
 *
 * - RP24: Rev. Proc. 2024-40, https://www.irs.gov/pub/irs-drop/rp-24-40.pdf
 * - RP25: Rev. Proc. 2025-32 § 3 (2025 items as modified by P.L. 119-21,
 *   the OBBBA), https://www.irs.gov/pub/irs-drop/rp-25-32.pdf. OBBBA § 70102
 *   raised only the 2025 basic standard deduction (RP25 § 3.01 removes
 *   RP24 § 2.15(1)); the rate tables, § 63(f) amounts and § 1(h)
 *   thresholds stand as RP24 printed them.
 * - T25: Pub 15-T (2025), https://www.irs.gov/pub/irs-prior/p15t--2025.pdf.
 *   Its tables predate the OBBBA and weren't reissued, so they embed the
 *   old $30,000 / $22,500 / $15,000 deductions; withholding for 2025 still
 *   follows them as printed.
 * - CMS25: CMS fact sheet, 2025 Medicare Parts A & B Premiums and
 *   Deductibles (Nov 8, 2024), https://www.cms.gov/newsroom/fact-sheets/2025-medicare-parts-b-premiums-and-deductibles
 * - HHS24: 2024 HHS Poverty Guidelines, 89 FR 2961,
 *   https://www.govinfo.gov/content/pkg/FR-2024-01-17/pdf/2024-00796.pdf
 * - `limits`: Notice 2024-80,
 *   https://www.irs.gov/pub/irs-drop/n-24-80.pdf; Rev. Proc. 2024-25,
 *   https://www.irs.gov/pub/irs-drop/rp-24-25.pdf;
 *   Pub 15 (2025), https://www.irs.gov/pub/irs-prior/p15--2025.pdf; the
 *   statute or regulation for the amounts the law fixes.
 */
import type { PublishedYear } from "./types";

export const PUBLISHED_2025: PublishedYear = {
  year: 2025,

  rateSchedule: {
    Single: {
      cite: "Rev. Proc. 2024-40 § 2.01 Table 3 (Unmarried Individuals), p. 6",
      value: [
        { over: 0, baseTax: 0, rate: 0.1 },
        { over: 11_925, baseTax: 1_192.5, rate: 0.12 },
        { over: 48_475, baseTax: 5_578.5, rate: 0.22 },
        { over: 103_350, baseTax: 17_651, rate: 0.24 },
        { over: 197_300, baseTax: 40_199, rate: 0.32 },
        { over: 250_525, baseTax: 57_231, rate: 0.35 },
        { over: 626_350, baseTax: 188_769.75, rate: 0.37 },
      ],
    },
    MFJ: {
      cite: "Rev. Proc. 2024-40 § 2.01 Table 1 (Married Filing Joint Returns and Surviving Spouses), p. 5",
      value: [
        { over: 0, baseTax: 0, rate: 0.1 },
        { over: 23_850, baseTax: 2_385, rate: 0.12 },
        { over: 96_950, baseTax: 11_157, rate: 0.22 },
        { over: 206_700, baseTax: 35_302, rate: 0.24 },
        { over: 394_600, baseTax: 80_398, rate: 0.32 },
        { over: 501_050, baseTax: 114_462, rate: 0.35 },
        { over: 751_600, baseTax: 202_154.5, rate: 0.37 },
      ],
    },
    HOH: {
      cite: "Rev. Proc. 2024-40 § 2.01 Table 2 (Heads of Households), p. 5",
      value: [
        { over: 0, baseTax: 0, rate: 0.1 },
        { over: 17_000, baseTax: 1_700, rate: 0.12 },
        { over: 64_850, baseTax: 7_442, rate: 0.22 },
        { over: 103_350, baseTax: 15_912, rate: 0.24 },
        { over: 197_300, baseTax: 38_460, rate: 0.32 },
        { over: 250_500, baseTax: 55_484, rate: 0.35 },
        { over: 626_350, baseTax: 187_031.5, rate: 0.37 },
      ],
    },
  },

  // OBBBA § 70102 (IRC § 63(c)(7)) as restated by RP25 § 3.01, which
  // removes RP24 § 2.15(1) (15,000 / 30,000 / 22,500).
  standardDeduction: {
    Single: {
      value: 15_750,
      cite: "Rev. Proc. 2025-32 § 3.01 (Unmarried Individuals), p. 9",
    },
    MFJ: {
      value: 31_500,
      cite: "Rev. Proc. 2025-32 § 3.01 (Married Filing Joint Returns and Surviving Spouses), p. 9",
    },
    HOH: {
      value: 23_625,
      cite: "Rev. Proc. 2025-32 § 3.01 (Heads of Households), p. 9",
    },
  },

  agedOrBlind: {
    married: { value: 1_600, cite: "Rev. Proc. 2024-40 § 2.15(3), p. 12" },
    unmarried: {
      value: 2_000,
      cite: "Rev. Proc. 2024-40 § 2.15(3) (unmarried and not a surviving spouse), p. 12",
    },
  },

  ltcg: {
    Single: {
      value: { zeroRateTop: 48_350, fifteenRateTop: 533_400 },
      cite: "Rev. Proc. 2024-40 § 2.03 (All Other Individuals), p. 7",
    },
    MFJ: {
      value: { zeroRateTop: 96_700, fifteenRateTop: 600_050 },
      cite: "Rev. Proc. 2024-40 § 2.03 (Married Filing Joint Returns and Surviving Spouse), p. 7",
    },
    HOH: {
      value: { zeroRateTop: 64_750, fifteenRateTop: 566_700 },
      cite: "Rev. Proc. 2024-40 § 2.03 (Heads of Household), p. 7",
    },
  },

  // Columns A, C, D of each annual schedule as printed.
  withholding: {
    Single: {
      standard: {
        cite: "Pub 15-T (2025) § 1, Annual Percentage Method tables, STANDARD, Single or Married Filing Separately, p. 11",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 6_400, tentative: 0, rate: 0.1 },
          { atLeast: 18_325, tentative: 1_192.5, rate: 0.12 },
          { atLeast: 54_875, tentative: 5_578.5, rate: 0.22 },
          { atLeast: 109_750, tentative: 17_651, rate: 0.24 },
          { atLeast: 203_700, tentative: 40_199, rate: 0.32 },
          { atLeast: 256_925, tentative: 57_231, rate: 0.35 },
          { atLeast: 632_750, tentative: 188_769.75, rate: 0.37 },
        ],
      },
      checkbox: {
        cite: "Pub 15-T (2025) § 1, Annual Percentage Method tables, Form W-4 Step 2 Checkbox, Single or Married Filing Separately, p. 11",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 7_500, tentative: 0, rate: 0.1 },
          { atLeast: 13_463, tentative: 596.25, rate: 0.12 },
          { atLeast: 31_738, tentative: 2_789.25, rate: 0.22 },
          { atLeast: 59_175, tentative: 8_825.5, rate: 0.24 },
          { atLeast: 106_150, tentative: 20_099.5, rate: 0.32 },
          { atLeast: 132_763, tentative: 28_615.5, rate: 0.35 },
          { atLeast: 320_675, tentative: 94_384.88, rate: 0.37 },
        ],
      },
    },
    MFJ: {
      standard: {
        cite: "Pub 15-T (2025) § 1, Annual Percentage Method tables, STANDARD, Married Filing Jointly, p. 11",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 17_100, tentative: 0, rate: 0.1 },
          { atLeast: 40_950, tentative: 2_385, rate: 0.12 },
          { atLeast: 114_050, tentative: 11_157, rate: 0.22 },
          { atLeast: 223_800, tentative: 35_302, rate: 0.24 },
          { atLeast: 411_700, tentative: 80_398, rate: 0.32 },
          { atLeast: 518_150, tentative: 114_462, rate: 0.35 },
          { atLeast: 768_700, tentative: 202_154.5, rate: 0.37 },
        ],
      },
      checkbox: {
        cite: "Pub 15-T (2025) § 1, Annual Percentage Method tables, Form W-4 Step 2 Checkbox, Married Filing Jointly, p. 11",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 15_000, tentative: 0, rate: 0.1 },
          { atLeast: 26_925, tentative: 1_192.5, rate: 0.12 },
          { atLeast: 63_475, tentative: 5_578.5, rate: 0.22 },
          { atLeast: 118_350, tentative: 17_651, rate: 0.24 },
          { atLeast: 212_300, tentative: 40_199, rate: 0.32 },
          { atLeast: 265_525, tentative: 57_231, rate: 0.35 },
          { atLeast: 390_800, tentative: 101_077.25, rate: 0.37 },
        ],
      },
    },
    HOH: {
      standard: {
        cite: "Pub 15-T (2025) § 1, Annual Percentage Method tables, STANDARD, Head of Household, p. 11",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 13_900, tentative: 0, rate: 0.1 },
          { atLeast: 30_900, tentative: 1_700, rate: 0.12 },
          { atLeast: 78_750, tentative: 7_442, rate: 0.22 },
          { atLeast: 117_250, tentative: 15_912, rate: 0.24 },
          { atLeast: 211_200, tentative: 38_460, rate: 0.32 },
          { atLeast: 264_400, tentative: 55_484, rate: 0.35 },
          { atLeast: 640_250, tentative: 187_031.5, rate: 0.37 },
        ],
      },
      checkbox: {
        cite: "Pub 15-T (2025) § 1, Annual Percentage Method tables, Form W-4 Step 2 Checkbox, Head of Household, p. 11",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 11_250, tentative: 0, rate: 0.1 },
          { atLeast: 19_750, tentative: 850, rate: 0.12 },
          { atLeast: 43_675, tentative: 3_721, rate: 0.22 },
          { atLeast: 62_925, tentative: 7_956, rate: 0.24 },
          { atLeast: 109_900, tentative: 19_230, rate: 0.32 },
          { atLeast: 136_500, tentative: 27_742, rate: 0.35 },
          { atLeast: 324_425, tentative: 93_515.75, rate: 0.37 },
        ],
      },
    },
  },

  // CMS fact sheet "2025 Medicare Parts A & B Premiums and Deductibles"
  // (Nov 8, 2024; 2023 MAGI). Part B from its "Full Part B Coverage"
  // table, Part D from its Part D table; each tier's MAGI is the lower
  // edge printed ("greater than", "greater than or equal to" at the top).
  irmaa: {
    individual: {
      cite: "CMS, 2025 Medicare Parts A & B Premiums and Deductibles (Nov 8, 2024), Part B (Full Part B Coverage) and Part D IRMAA tables, individual tax returns",
      value: [
        { over: 106_000, partB: 74.0, partD: 13.7 },
        { over: 133_000, partB: 185.0, partD: 35.3 },
        { over: 167_000, partB: 295.9, partD: 57.0 },
        { over: 200_000, partB: 406.9, partD: 78.6 },
        { over: 500_000, partB: 443.9, partD: 85.8 },
      ],
    },
    joint: {
      cite: "CMS, 2025 Medicare Parts A & B Premiums and Deductibles (Nov 8, 2024), Part B (Full Part B Coverage) and Part D IRMAA tables, joint tax returns",
      value: [
        { over: 212_000, partB: 74.0, partD: 13.7 },
        { over: 266_000, partB: 185.0, partD: 35.3 },
        { over: 334_000, partB: 295.9, partD: 57.0 },
        { over: 400_000, partB: 406.9, partD: 78.6 },
        { over: 750_000, partB: 443.9, partD: 85.8 },
      ],
    },
  },

  // 2025 coverage uses the guidelines HHS published in 2024.
  fpl: {
    cite: "HHS, Annual Update of the HHS Poverty Guidelines, 89 FR 2961 (Jan 17, 2024), 2024 guidelines for the 48 contiguous states and DC, p. 2962",
    value: {
      1: 15_060,
      2: 20_440,
      3: 25_820,
      4: 31_200,
      5: 36_580,
      6: 41_960,
      7: 47_340,
      8: 52_720,
    },
  },

  limits: {
    "401k_employee_limit": {
      value: 23_500,
      cite: "Notice 2024-80, § 402(g)(1) elective deferrals, p. 1",
    },
    "401k_catchup_limit": {
      value: 7_500,
      cite: "Notice 2024-80, § 414(v)(2)(B)(i) catch-up, age 50 or over, p. 1",
    },
    "401k_super_catchup_limit": {
      value: 11_250,
      cite: "Notice 2024-80, § 414(v)(2)(E)(i) catch-up, age 60 to 63, pp. 1-2",
    },
    "401k_total_additions_limit": {
      value: 70_000,
      cite: "Notice 2024-80, § 415(c)(1)(A) defined contribution limit, p. 1",
    },
    "401k_compensation_limit": {
      value: 350_000,
      cite: "Notice 2024-80, § 401(a)(17) annual compensation limit, p. 2",
    },
    ira_limit: {
      value: 7_000,
      cite: "Notice 2024-80, § 219(b)(5)(A) deductible amount, p. 4",
    },
    ira_catchup_limit: {
      value: 1_000,
      cite: "Notice 2024-80, § 219(b)(5)(B)(ii) age 50 or over, p. 4",
    },
    roth_ira_phaseout_start_single: {
      value: 150_000,
      cite: "Notice 2024-80, § 408A(c)(3)(A) range for singles and heads of household, p. 5",
    },
    roth_ira_phaseout_end_single: {
      value: 165_000,
      cite: "Notice 2024-80, § 408A(c)(3)(A) range for singles and heads of household, p. 5",
    },
    roth_ira_phaseout_start_hoh: {
      value: 150_000,
      cite: "Notice 2024-80, § 408A(c)(3)(A) range for singles and heads of household, p. 5",
    },
    roth_ira_phaseout_end_hoh: {
      value: 165_000,
      cite: "Notice 2024-80, § 408A(c)(3)(A) range for singles and heads of household, p. 5",
    },
    roth_ira_phaseout_start_mfj: {
      value: 236_000,
      cite: "Notice 2024-80, § 408A(c)(3)(A) range for married couples filing jointly, p. 5",
    },
    roth_ira_phaseout_end_mfj: {
      value: 246_000,
      cite: "Notice 2024-80, § 408A(c)(3)(A) range for married couples filing jointly, p. 5",
    },
    ira_deduction_phaseout_start_single: {
      value: 79_000,
      cite: "Notice 2024-80, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_end_single: {
      value: 89_000,
      cite: "Notice 2024-80, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_start_hoh: {
      value: 79_000,
      cite: "Notice 2024-80, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_end_hoh: {
      value: 89_000,
      cite: "Notice 2024-80, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_start_mfj: {
      value: 126_000,
      cite: "Notice 2024-80, § 219(g)(2)(A) range for married couples filing jointly, contributor an active participant, p. 4",
    },
    ira_deduction_phaseout_end_mfj: {
      value: 146_000,
      cite: "Notice 2024-80, § 219(g)(2)(A) range for married couples filing jointly, contributor an active participant, p. 4",
    },
    qcd_annual_limit: {
      value: 108_000,
      cite: "Notice 2024-80, § 408(d)(8)(A) qualified charitable distributions, p. 5",
    },
    hsa_individual_limit: {
      value: 4_300,
      cite: "Rev. Proc. 2024-25 § 2.01(1), self-only coverage, p. 1",
    },
    hsa_family_limit: {
      value: 8_550,
      cite: "Rev. Proc. 2024-25 § 2.01(1), family coverage, p. 2",
    },
    hsa_catchup_limit: {
      value: 1_000,
      cite: "IRC § 223(b)(3)(B), age 55 or over; not indexed",
    },
    hdhp_min_deductible_self: {
      value: 1_650,
      cite: "Rev. Proc. 2024-25 § 2.01(2), self-only minimum deductible, p. 2",
    },
    hdhp_min_deductible_family: {
      value: 3_300,
      cite: "Rev. Proc. 2024-25 § 2.01(2), family minimum deductible, p. 2",
    },
    ss_wage_base: {
      value: 176_100,
      cite: "Pub 15 (2025), What's New, Social security and Medicare tax for 2025",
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
      cite: "Treas. Reg. § 31.3402(g)-1(a)(7)(iii)(F) at the IRC § 1(j)(2) rates; Pub 15 (2025) § 7",
    },
    supplemental_mandatory_rate: {
      value: 0.37,
      cite: "Treas. Reg. § 31.3402(g)-1(a)(2), the highest IRC § 1(j)(2) rate",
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
      value: 2_200,
      cite: "IRC § 24(h)(2): $2,200 in place of the $1,000 in § 24(a); indexed only for years after 2025 (§ 24(i)(2)). Rev. Proc. 2025-32 § 2.03 says the same",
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
