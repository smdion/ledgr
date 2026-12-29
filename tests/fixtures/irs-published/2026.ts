/**
 * 2026 tax figures as published, hand-keyed from each document (read
 * 2026-11-03), never from `tax-data/us-federal/2026.json`. Checked by
 * `tests/tax-data/irs-published.test.ts`.
 *
 * - RP25: Rev. Proc. 2025-32 § 4 (2026 items, as in effect on
 *   2025-10-09), https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
 * - T26: Pub 15-T (2026), Dec 3, 2025,
 *   https://www.irs.gov/pub/irs-prior/p15t--2026.pdf
 * - CMS26: CMS fact sheet, 2026 Medicare Parts A & B Premiums and
 *   Deductibles (Nov 14, 2025), https://www.cms.gov/newsroom/fact-sheets/2026-medicare-parts-b-premiums-deductibles
 * - HHS25: 2025 HHS Poverty Guidelines, 90 FR 5917,
 *   https://www.govinfo.gov/content/pkg/FR-2025-01-17/pdf/2025-01377.pdf
 * - `limits`: Notice 2025-67,
 *   https://www.irs.gov/pub/irs-drop/n-25-67.pdf; Rev. Proc. 2025-19,
 *   https://www.irs.gov/pub/irs-drop/rp-25-19.pdf;
 *   Pub 15 (2026), https://www.irs.gov/pub/irs-prior/p15--2026.pdf; the
 *   statute or regulation for the amounts the law fixes.
 */
import type { PublishedYear } from "./types";

export const PUBLISHED_2026: PublishedYear = {
  year: 2026,

  rateSchedule: {
    Single: {
      cite: "Rev. Proc. 2025-32 § 4.01 Table 3 (Unmarried Individuals), p. 11",
      value: [
        { over: 0, baseTax: 0, rate: 0.1 },
        { over: 12_400, baseTax: 1_240, rate: 0.12 },
        { over: 50_400, baseTax: 5_800, rate: 0.22 },
        { over: 105_700, baseTax: 17_966, rate: 0.24 },
        { over: 201_775, baseTax: 41_024, rate: 0.32 },
        { over: 256_225, baseTax: 58_448, rate: 0.35 },
        { over: 640_600, baseTax: 192_979.25, rate: 0.37 },
      ],
    },
    MFJ: {
      cite: "Rev. Proc. 2025-32 § 4.01 Table 1 (Married Filing Joint Returns and Surviving Spouses), p. 10",
      value: [
        { over: 0, baseTax: 0, rate: 0.1 },
        { over: 24_800, baseTax: 2_480, rate: 0.12 },
        { over: 100_800, baseTax: 11_600, rate: 0.22 },
        { over: 211_400, baseTax: 35_932, rate: 0.24 },
        { over: 403_550, baseTax: 82_048, rate: 0.32 },
        { over: 512_450, baseTax: 116_896, rate: 0.35 },
        { over: 768_700, baseTax: 206_583.5, rate: 0.37 },
      ],
    },
    HOH: {
      cite: "Rev. Proc. 2025-32 § 4.01 Table 2 (Heads of Households), pp. 10-11",
      value: [
        { over: 0, baseTax: 0, rate: 0.1 },
        { over: 17_700, baseTax: 1_770, rate: 0.12 },
        { over: 67_450, baseTax: 7_740, rate: 0.22 },
        { over: 105_700, baseTax: 16_155, rate: 0.24 },
        { over: 201_750, baseTax: 39_207, rate: 0.32 },
        { over: 256_200, baseTax: 56_631, rate: 0.35 },
        { over: 640_600, baseTax: 191_171, rate: 0.37 },
      ],
    },
  },

  standardDeduction: {
    Single: {
      value: 16_100,
      cite: "Rev. Proc. 2025-32 § 4.14(1) (Unmarried Individuals), p. 18",
    },
    MFJ: {
      value: 32_200,
      cite: "Rev. Proc. 2025-32 § 4.14(1) (Married Filing Joint Returns and Surviving Spouses), p. 18",
    },
    HOH: {
      value: 24_150,
      cite: "Rev. Proc. 2025-32 § 4.14(1) (Heads of Households), p. 18",
    },
  },

  agedOrBlind: {
    married: { value: 1_650, cite: "Rev. Proc. 2025-32 § 4.14(3), p. 18" },
    unmarried: {
      value: 2_050,
      cite: "Rev. Proc. 2025-32 § 4.14(3) (unmarried and not a surviving spouse), p. 18",
    },
  },

  ltcg: {
    Single: {
      value: { zeroRateTop: 49_450, fifteenRateTop: 545_500 },
      cite: "Rev. Proc. 2025-32 § 4.03 (All Other Individuals), p. 13",
    },
    MFJ: {
      value: { zeroRateTop: 98_900, fifteenRateTop: 613_700 },
      cite: "Rev. Proc. 2025-32 § 4.03 (Married Filing Joint Returns and Surviving Spouse), p. 13",
    },
    HOH: {
      value: { zeroRateTop: 66_200, fifteenRateTop: 579_600 },
      cite: "Rev. Proc. 2025-32 § 4.03 (Heads of Household), p. 13",
    },
  },

  // Columns A, C, D of each annual schedule as printed.
  withholding: {
    Single: {
      standard: {
        cite: "Pub 15-T (2026) § 1, Annual Percentage Method tables, STANDARD, Single or Married Filing Separately, p. 12",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 7_500, tentative: 0, rate: 0.1 },
          { atLeast: 19_900, tentative: 1_240, rate: 0.12 },
          { atLeast: 57_900, tentative: 5_800, rate: 0.22 },
          { atLeast: 113_200, tentative: 17_966, rate: 0.24 },
          { atLeast: 209_275, tentative: 41_024, rate: 0.32 },
          { atLeast: 263_725, tentative: 58_448, rate: 0.35 },
          { atLeast: 648_100, tentative: 192_979.25, rate: 0.37 },
        ],
      },
      checkbox: {
        cite: "Pub 15-T (2026) § 1, Annual Percentage Method tables, Form W-4 Step 2 Checkbox, Single or Married Filing Separately, p. 12",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 8_050, tentative: 0, rate: 0.1 },
          { atLeast: 14_250, tentative: 620, rate: 0.12 },
          { atLeast: 33_250, tentative: 2_900, rate: 0.22 },
          { atLeast: 60_900, tentative: 8_983, rate: 0.24 },
          { atLeast: 108_938, tentative: 20_512, rate: 0.32 },
          { atLeast: 136_163, tentative: 29_224, rate: 0.35 },
          { atLeast: 328_350, tentative: 96_489.63, rate: 0.37 },
        ],
      },
    },
    MFJ: {
      standard: {
        cite: "Pub 15-T (2026) § 1, Annual Percentage Method tables, STANDARD, Married Filing Jointly, p. 12",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 19_300, tentative: 0, rate: 0.1 },
          { atLeast: 44_100, tentative: 2_480, rate: 0.12 },
          { atLeast: 120_100, tentative: 11_600, rate: 0.22 },
          { atLeast: 230_700, tentative: 35_932, rate: 0.24 },
          { atLeast: 422_850, tentative: 82_048, rate: 0.32 },
          { atLeast: 531_750, tentative: 116_896, rate: 0.35 },
          { atLeast: 788_000, tentative: 206_583.5, rate: 0.37 },
        ],
      },
      checkbox: {
        cite: "Pub 15-T (2026) § 1, Annual Percentage Method tables, Form W-4 Step 2 Checkbox, Married Filing Jointly, p. 12",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 16_100, tentative: 0, rate: 0.1 },
          { atLeast: 28_500, tentative: 1_240, rate: 0.12 },
          { atLeast: 66_500, tentative: 5_800, rate: 0.22 },
          { atLeast: 121_800, tentative: 17_966, rate: 0.24 },
          { atLeast: 217_875, tentative: 41_024, rate: 0.32 },
          { atLeast: 272_325, tentative: 58_448, rate: 0.35 },
          { atLeast: 400_450, tentative: 103_291.75, rate: 0.37 },
        ],
      },
    },
    HOH: {
      standard: {
        cite: "Pub 15-T (2026) § 1, Annual Percentage Method tables, STANDARD, Head of Household, p. 12",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 15_550, tentative: 0, rate: 0.1 },
          { atLeast: 33_250, tentative: 1_770, rate: 0.12 },
          { atLeast: 83_000, tentative: 7_740, rate: 0.22 },
          { atLeast: 121_250, tentative: 16_155, rate: 0.24 },
          { atLeast: 217_300, tentative: 39_207, rate: 0.32 },
          { atLeast: 271_750, tentative: 56_631, rate: 0.35 },
          { atLeast: 656_150, tentative: 191_171, rate: 0.37 },
        ],
      },
      checkbox: {
        cite: "Pub 15-T (2026) § 1, Annual Percentage Method tables, Form W-4 Step 2 Checkbox, Head of Household, p. 12",
        value: [
          { atLeast: 0, tentative: 0, rate: 0 },
          { atLeast: 12_075, tentative: 0, rate: 0.1 },
          { atLeast: 20_925, tentative: 885, rate: 0.12 },
          { atLeast: 45_800, tentative: 3_870, rate: 0.22 },
          { atLeast: 64_925, tentative: 8_077.5, rate: 0.24 },
          { atLeast: 112_950, tentative: 19_603.5, rate: 0.32 },
          { atLeast: 140_175, tentative: 28_315.5, rate: 0.35 },
          { atLeast: 332_375, tentative: 95_585.5, rate: 0.37 },
        ],
      },
    },
  },

  // CMS fact sheet "2026 Medicare Parts A & B Premiums and Deductibles"
  // (Nov 14, 2025; 2024 MAGI). Part B from its "Full Part B Coverage"
  // table, Part D from its Part D table; each tier's MAGI is the lower
  // edge printed ("greater than", "greater than or equal to" at the top).
  irmaa: {
    individual: {
      cite: "CMS, 2026 Medicare Parts A & B Premiums and Deductibles (Nov 14, 2025), Part B (Full Part B Coverage) and Part D IRMAA tables, individual tax returns",
      value: [
        { over: 109_000, partB: 81.2, partD: 14.5 },
        { over: 137_000, partB: 202.9, partD: 37.5 },
        { over: 171_000, partB: 324.6, partD: 60.4 },
        { over: 205_000, partB: 446.3, partD: 83.3 },
        { over: 500_000, partB: 487.0, partD: 91.0 },
      ],
    },
    joint: {
      cite: "CMS, 2026 Medicare Parts A & B Premiums and Deductibles (Nov 14, 2025), Part B (Full Part B Coverage) and Part D IRMAA tables, joint tax returns",
      value: [
        { over: 218_000, partB: 81.2, partD: 14.5 },
        { over: 274_000, partB: 202.9, partD: 37.5 },
        { over: 342_000, partB: 324.6, partD: 60.4 },
        { over: 410_000, partB: 446.3, partD: 83.3 },
        { over: 750_000, partB: 487.0, partD: 91.0 },
      ],
    },
  },

  // 2026 coverage uses the guidelines HHS published in 2025.
  fpl: {
    cite: "HHS, Annual Update of the HHS Poverty Guidelines, 90 FR 5917 (Jan 17, 2025), 2025 guidelines for the 48 contiguous states and DC, p. 5917",
    value: {
      1: 15_650,
      2: 21_150,
      3: 26_650,
      4: 32_150,
      5: 37_650,
      6: 43_150,
      7: 48_650,
      8: 54_150,
    },
  },

  limits: {
    "401k_employee_limit": {
      value: 24_500,
      cite: "Notice 2025-67, § 402(g)(1) elective deferrals, p. 1",
    },
    "401k_catchup_limit": {
      value: 8_000,
      cite: "Notice 2025-67, § 414(v)(2)(B)(i) catch-up, age 50 or over, p. 1",
    },
    "401k_super_catchup_limit": {
      value: 11_250,
      cite: "Notice 2025-67, § 414(v)(2)(E)(i) catch-up, age 60 to 63, pp. 1-2",
    },
    "401k_total_additions_limit": {
      value: 72_000,
      cite: "Notice 2025-67, § 415(c)(1)(A) defined contribution limit, p. 1",
    },
    "401k_compensation_limit": {
      value: 360_000,
      cite: "Notice 2025-67, § 401(a)(17) annual compensation limit, p. 2",
    },
    ira_limit: {
      value: 7_500,
      cite: "Notice 2025-67, § 219(b)(5)(A) deductible amount, p. 4",
    },
    ira_catchup_limit: {
      value: 1_100,
      cite: "Notice 2025-67, § 219(b)(5)(B)(ii) age 50 or over, p. 4",
    },
    roth_ira_phaseout_start_single: {
      value: 153_000,
      cite: "Notice 2025-67, § 408A(c)(3)(A) range for singles and heads of household, p. 5",
    },
    roth_ira_phaseout_end_single: {
      value: 168_000,
      cite: "Notice 2025-67, § 408A(c)(3)(A) range for singles and heads of household, p. 5",
    },
    roth_ira_phaseout_start_hoh: {
      value: 153_000,
      cite: "Notice 2025-67, § 408A(c)(3)(A) range for singles and heads of household, p. 5",
    },
    roth_ira_phaseout_end_hoh: {
      value: 168_000,
      cite: "Notice 2025-67, § 408A(c)(3)(A) range for singles and heads of household, p. 5",
    },
    roth_ira_phaseout_start_mfj: {
      value: 242_000,
      cite: "Notice 2025-67, § 408A(c)(3)(A) range for married couples filing jointly, p. 5",
    },
    roth_ira_phaseout_end_mfj: {
      value: 252_000,
      cite: "Notice 2025-67, § 408A(c)(3)(A) range for married couples filing jointly, p. 5",
    },
    ira_deduction_phaseout_start_single: {
      value: 81_000,
      cite: "Notice 2025-67, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_end_single: {
      value: 91_000,
      cite: "Notice 2025-67, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_start_hoh: {
      value: 81_000,
      cite: "Notice 2025-67, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_end_hoh: {
      value: 91_000,
      cite: "Notice 2025-67, § 219(g)(2)(A) range for single and head of household active participants, p. 4",
    },
    ira_deduction_phaseout_start_mfj: {
      value: 129_000,
      cite: "Notice 2025-67, § 219(g)(2)(A) range for married couples filing jointly, contributor an active participant, p. 4",
    },
    ira_deduction_phaseout_end_mfj: {
      value: 149_000,
      cite: "Notice 2025-67, § 219(g)(2)(A) range for married couples filing jointly, contributor an active participant, p. 4",
    },
    qcd_annual_limit: {
      value: 111_000,
      cite: "Notice 2025-67, § 408(d)(8)(A) qualified charitable distributions, p. 5",
    },
    hsa_individual_limit: {
      value: 4_400,
      cite: "Rev. Proc. 2025-19 § 2.01(1), self-only coverage, p. 2",
    },
    hsa_family_limit: {
      value: 8_750,
      cite: "Rev. Proc. 2025-19 § 2.01(1), family coverage, p. 2",
    },
    hsa_catchup_limit: {
      value: 1_000,
      cite: "IRC § 223(b)(3)(B), age 55 or over; not indexed",
    },
    hdhp_min_deductible_self: {
      value: 1_700,
      cite: "Rev. Proc. 2025-19 § 2.01(2), self-only minimum deductible, p. 2",
    },
    hdhp_min_deductible_family: {
      value: 3_400,
      cite: "Rev. Proc. 2025-19 § 2.01(2), family minimum deductible, p. 2",
    },
    ss_wage_base: {
      value: 184_500,
      cite: "Pub 15 (2026), What's New, Social security and Medicare tax for 2026",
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
      cite: "Treas. Reg. § 31.3402(g)-1(a)(7)(iii)(F) at the IRC § 1(j)(2) rates; Pub 15 (2026) § 7",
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
      cite: "Rev. Proc. 2025-32 § 4.05(1), PDF p. 14",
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
