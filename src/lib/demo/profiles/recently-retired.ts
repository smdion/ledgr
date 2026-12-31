// Recently Retired demo profile: one object literal in banner-comment sections
// (People → … → App settings); accountPerformanceRows turns PERF_HISTORY into rows.
import type { DemoProfile } from "../types";
import {
  PERF_CATEGORY_RETIREMENT,
  PERF_CATEGORY_DEFAULT,
} from "@/lib/config/display-labels";
import {
  SK_BUDGET_ACTIVE_COLUMN,
  SK_EFUND_BUDGET_COLUMN,
  SK_TAX_FILING_STATUS,
} from "@/lib/constants/settings-keys";

// ── Per-account performance history (10 years × 7 accounts, then 2026) ──
// Hand-written, one row per account-year in seeding order (columns: PerfRow).
const PERF_ACCOUNTS = {
  j401k: { institution: "Fidelity", label: "James 401k", owner: "James" },
  jRollover: {
    institution: "Fidelity",
    label: "James Rollover IRA",
    owner: "James",
  },
  jRoth: { institution: "Fidelity", label: "James Roth IRA", owner: "James" },
  p403b: { institution: "Vanguard", label: "Patricia 403b", owner: "Patricia" },
  pRollover: {
    institution: "Vanguard",
    label: "Patricia Rollover IRA",
    owner: "Patricia",
  },
  pRoth: {
    institution: "Vanguard",
    label: "Patricia Roth IRA",
    owner: "Patricia",
  },
  joint: { institution: "Schwab", label: "Joint Brokerage", owner: "James" },
} as const;

type PerfRow = [
  account: keyof typeof PERF_ACCOUNTS,
  year: number,
  begin: number,
  contributions: number,
  gainLoss: number,
  end: number,
  /** A fraction: 0.115 = 11.5%. */
  annualReturn: number,
  employer: number,
  fees: number,
];

// prettier-ignore
const PERF_HISTORY: PerfRow[] = [
  ["j401k", 2016, 900000, 37000, 108000, 1045000, 0.115, 18000, 1800],
  ["j401k", 2017, 1045000, 38000, 219000, 1302000, 0.202, 19000, 1800],
  ["j401k", 2018, 1302000, 39000, -59000, 1282000, -0.044, 19500, 1800],
  ["j401k", 2019, 1282000, 40000, 373000, 1695000, 0.282, 20000, 1800],
  ["j401k", 2020, 1695000, 41000, 297000, 2033000, 0.171, 20500, 1800],
  ["j401k", 2021, 2033000, 42000, 527000, 2602000, 0.254, 21000, 1800],
  ["j401k", 2022, 2602000, 43000, -491000, 2154000, -0.186, 21500, 1800],
  ["j401k", 2023, 2154000, 44000, 551000, 2749000, 0.251, 22000, 1800],
  ["j401k", 2024, 2749000, 20000, 222000, 2991000, 0.079, 12000, 1400],
  ["j401k", 2025, 2991000, 0, -117000, 2874000, -0.038, 0, 1000],
  ["jRollover", 2016, 500000, 0, 58000, 558000, 0.116, 0, 1000],
  ["jRollover", 2017, 558000, 0, 113000, 671000, 0.203, 0, 1000],
  ["jRollover", 2018, 671000, 0, -30000, 641000, -0.045, 0, 1000],
  ["jRollover", 2019, 641000, 0, 181000, 822000, 0.282, 0, 1000],
  ["jRollover", 2020, 822000, 0, 141000, 963000, 0.172, 0, 1000],
  ["jRollover", 2021, 963000, 0, 244000, 1207000, 0.253, 0, 1000],
  ["jRollover", 2022, 1207000, 0, -224000, 983000, -0.186, 0, 1000],
  ["jRollover", 2023, 983000, 0, 247000, 1230000, 0.251, 0, 1000],
  ["jRollover", 2024, 1230000, 0, 97000, 1327000, 0.079, 0, 700],
  ["jRollover", 2025, 1327000, 0, -50000, 1277000, -0.038, 0, 600],
  ["jRoth", 2016, 120000, 7000, 15000, 142000, 0.118, 0, 0],
  ["jRoth", 2017, 142000, 7000, 30000, 179000, 0.201, 0, 0],
  ["jRoth", 2018, 179000, 8000, -8000, 179000, -0.043, 0, 0],
  ["jRoth", 2019, 179000, 8000, 53000, 240000, 0.283, 0, 0],
  ["jRoth", 2020, 240000, 8500, 43000, 291500, 0.173, 0, 0],
  ["jRoth", 2021, 291500, 8500, 76000, 376000, 0.253, 0, 0],
  ["jRoth", 2022, 376000, 9000, -72000, 313000, -0.187, 0, 0],
  ["jRoth", 2023, 313000, 9000, 81000, 403000, 0.252, 0, 0],
  ["jRoth", 2024, 403000, 5000, 32000, 440000, 0.078, 0, 0],
  ["jRoth", 2025, 440000, 0, -17000, 423000, -0.039, 0, 0],
  ["p403b", 2016, 230000, 9000, 28000, 267000, 0.117, 0, 650],
  ["p403b", 2017, 267000, 9500, 56000, 332500, 0.203, 0, 650],
  ["p403b", 2018, 332500, 9500, -15000, 327000, -0.044, 0, 650],
  ["p403b", 2019, 327000, 10000, 95000, 432000, 0.282, 0, 650],
  ["p403b", 2020, 432000, 10000, 76000, 518000, 0.172, 0, 650],
  ["p403b", 2021, 518000, 10000, 134000, 662000, 0.254, 0, 650],
  ["p403b", 2022, 662000, 10500, -125000, 547500, -0.186, 0, 650],
  ["p403b", 2023, 547500, 11000, 140000, 698500, 0.251, 0, 650],
  ["p403b", 2024, 698500, 15000, 56000, 769500, 0.079, 0, 500],
  ["p403b", 2025, 769500, 0, -29000, 740500, -0.038, 0, 400],
  ["pRollover", 2016, 90000, 0, 10000, 100000, 0.111, 0, 250],
  ["pRollover", 2017, 100000, 0, 20000, 120000, 0.2, 0, 250],
  ["pRollover", 2018, 120000, 0, -5000, 115000, -0.042, 0, 250],
  ["pRollover", 2019, 115000, 0, 33000, 148000, 0.287, 0, 250],
  ["pRollover", 2020, 148000, 0, 25000, 173000, 0.169, 0, 250],
  ["pRollover", 2021, 173000, 0, 44000, 217000, 0.254, 0, 250],
  ["pRollover", 2022, 217000, 0, -40000, 177000, -0.184, 0, 250],
  ["pRollover", 2023, 177000, 0, 44000, 221000, 0.249, 0, 250],
  ["pRollover", 2024, 221000, 0, 18000, 239000, 0.081, 0, 200],
  ["pRollover", 2025, 239000, 0, -9000, 230000, -0.038, 0, 100],
  ["pRoth", 2016, 52000, 3500, 6500, 62000, 0.117, 0, 0],
  ["pRoth", 2017, 62000, 3500, 13000, 78500, 0.198, 0, 0],
  ["pRoth", 2018, 78500, 3500, -3500, 78500, -0.043, 0, 0],
  ["pRoth", 2019, 78500, 4000, 23000, 105500, 0.279, 0, 0],
  ["pRoth", 2020, 105500, 4000, 19000, 128500, 0.174, 0, 0],
  ["pRoth", 2021, 128500, 4500, 34000, 167000, 0.256, 0, 0],
  ["pRoth", 2022, 167000, 4500, -32000, 139500, -0.186, 0, 0],
  ["pRoth", 2023, 139500, 5000, 36000, 180500, 0.249, 0, 0],
  ["pRoth", 2024, 180500, 4500, 15000, 200000, 0.081, 0, 0],
  ["pRoth", 2025, 200000, 0, -8000, 192000, -0.04, 0, 0],
  ["joint", 2016, 160000, 32000, 19000, 211000, 0.099, 0, 250],
  ["joint", 2017, 211000, 32000, 37000, 280000, 0.152, 0, 250],
  ["joint", 2018, 280000, 32000, -9000, 303000, -0.029, 0, 250],
  ["joint", 2019, 303000, 32000, 60000, 395000, 0.179, 0, 250],
  ["joint", 2020, 395000, 40000, 45000, 480000, 0.103, 0, 250],
  ["joint", 2021, 480000, 48000, 83000, 611000, 0.157, 0, 250],
  ["joint", 2022, 611000, 53000, -78000, 586000, -0.117, 0, 400],
  ["joint", 2023, 586000, 60000, 82000, 728000, 0.127, 0, 400],
  ["joint", 2024, 728000, 67000, 25000, 820000, 0.031, 0, 400],
  ["joint", 2025, 820000, 0, -6000, 814000, -0.007, 0, 400],
  ["j401k", 2026, 2874000, 0, -74000, 1800000, -0.026, 0, 250],
  ["jRollover", 2026, 1277000, 0, -37000, 1000000, -0.029, 0, 150],
  ["jRoth", 2026, 423000, 0, -13000, 350000, -0.031, 0, 0],
  ["p403b", 2026, 740500, 0, -15500, 500000, -0.021, 0, 100],
  ["pRollover", 2026, 230000, 0, -5000, 200000, -0.022, 0, 25],
  ["pRoth", 2026, 192000, 0, -4000, 150000, -0.021, 0, 0],
  ["joint", 2026, 814000, 0, -14000, 1000000, -0.017, 0, 100],
];

/** The history rows as the profile stores them (amounts as strings). */
function accountPerformanceRows(): DemoProfile["accountPerformance"] {
  return PERF_HISTORY.map(
    ([account, year, begin, contribution, gain, end, ret, employer, fees]) => {
      const { institution, label, owner } = PERF_ACCOUNTS[account];
      return {
        year,
        institution,
        accountLabel: label,
        ownerPersonName: owner,
        beginningBalance: String(begin),
        totalContributions: String(contribution),
        yearlyGainLoss: String(gain),
        endingBalance: String(end),
        annualReturnPct: String(ret),
        employerContributions: String(employer),
        fees: String(fees),
        parentCategory: PERF_CATEGORY_RETIREMENT as "Retirement",
        performanceAccountLabel: label,
      };
    },
  );
}

export const recentlyRetiredProfile: DemoProfile = {
  slug: "recently-retired",
  name: "Recently Retired",
  description:
    "Retired couple, $5M invested, delaying Social Security to 70, navigating required withdrawals (RMD) and the Roth conversion window.",
  keyStats: { savingsRate: "N/A" },

  // ── People ────────────────────────────────────────────────────────────────
  people: [
    { name: "James", dateOfBirth: "1959-03-22", isPrimaryUser: true },
    { name: "Patricia", dateOfBirth: "1961-08-10", isPrimaryUser: false },
  ],

  // ── Jobs (both retired — end dates present) ──────────────────────────────
  jobs: [
    {
      personName: "James",
      employerName: "Acme Corp",
      title: "VP of Operations",
      annualSalary: "210000",
      payPeriod: "semimonthly",
      payWeek: "na",
      startDate: "1995-06-01",
      anchorPayDate: null,
      endDate: "2024-12-31",
      bonusPercent: "0.12",
      bonusMonth: 3,
      w4FilingStatus: "MFJ",
    },
    {
      personName: "Patricia",
      employerName: "Lincoln High School",
      title: "History Teacher",
      annualSalary: "65000",
      payPeriod: "semimonthly",
      payWeek: "na",
      startDate: "1992-08-15",
      anchorPayDate: null,
      endDate: "2025-06-30",
      bonusPercent: "0",
      bonusMonth: null,
      w4FilingStatus: "MFJ",
    },
  ],

  // ── Budget profiles & line items ─────────────────────────────────────────
  budgetProfiles: [
    {
      name: "Retirement Budget",
      isActive: true,
      columnLabels: ["Lean", "Normal", "Travel Year"],
      columnMonths: null,
    },
  ],

  budgetItems: [
    // Housing — paid-off home
    {
      profileName: "Retirement Budget",
      category: "Housing",
      countsAs: "housing",
      subcategory: "Property Tax",
      isEssential: true,
      amounts: [500, 500, 500],
    },
    {
      profileName: "Retirement Budget",
      category: "Housing",
      countsAs: "insurance",
      subcategory: "Homeowners Insurance",
      isEssential: true,
      amounts: [200, 200, 200],
    },
    {
      profileName: "Retirement Budget",
      category: "Housing",
      countsAs: "utilities",
      subcategory: "Utilities",
      isEssential: true,
      amounts: [200, 250, 250],
    },
    {
      profileName: "Retirement Budget",
      category: "Housing",
      countsAs: "housing",
      subcategory: "Maintenance",
      isEssential: true,
      amounts: [200, 350, 350],
    },
    // Food
    {
      profileName: "Retirement Budget",
      category: "Food",
      countsAs: "food",
      subcategory: "Groceries",
      isEssential: true,
      amounts: [500, 650, 700],
    },
    {
      profileName: "Retirement Budget",
      category: "Food",
      countsAs: "food",
      subcategory: "Dining Out",
      isEssential: false,
      amounts: [100, 250, 400],
    },
    // Transportation — two paid-off cars
    {
      profileName: "Retirement Budget",
      category: "Transportation",
      countsAs: "transportation",
      subcategory: "Gas & Maintenance",
      isEssential: true,
      amounts: [200, 300, 350],
    },
    {
      profileName: "Retirement Budget",
      category: "Transportation",
      countsAs: "insurance",
      subcategory: "Insurance",
      isEssential: true,
      amounts: [180, 180, 180],
    },
    // Health — Medicare + supplement
    {
      profileName: "Retirement Budget",
      category: "Health",
      countsAs: "insurance",
      subcategory: "Medicare Premiums",
      isEssential: true,
      amounts: [400, 400, 400],
    },
    {
      profileName: "Retirement Budget",
      category: "Health",
      countsAs: "medical",
      subcategory: "Prescriptions & Copays",
      isEssential: true,
      amounts: [100, 200, 200],
    },
    // Personal
    {
      profileName: "Retirement Budget",
      category: "Personal",
      countsAs: "recreation",
      subcategory: "Travel",
      isEssential: false,
      amounts: [300, 800, 2000],
    },
    {
      profileName: "Retirement Budget",
      category: "Personal",
      countsAs: "recreation",
      subcategory: "Hobbies & Golf",
      isEssential: false,
      amounts: [100, 250, 350],
    },
    {
      profileName: "Retirement Budget",
      category: "Personal",
      countsAs: "personal",
      subcategory: "Subscriptions",
      isEssential: false,
      amounts: [30, 60, 60],
    },
    // Giving
    {
      profileName: "Retirement Budget",
      category: "Giving",
      countsAs: "giving",
      subcategory: "Charitable",
      isEssential: false,
      amounts: [200, 400, 600],
    },
    {
      profileName: "Retirement Budget",
      category: "Giving",
      countsAs: "personal",
      subcategory: "Family Gifts",
      isEssential: false,
      amounts: [100, 250, 500],
    },
  ],

  // ── Savings (sinking funds) ──────────────────────────────────────────────
  savingsGoals: [
    {
      name: "Emergency Fund",
      targetAmount: null,
      targetMonths: 12,
      priority: 1,
      isEmergencyFund: true,
      monthlyContribution: "0",
      allocationPercent: null,
    },
    {
      name: "Home Repair Reserve",
      targetAmount: "25000",
      targetMonths: null,
      priority: 2,
      isEmergencyFund: false,
      monthlyContribution: "0",
      allocationPercent: null,
    },
  ],

  savingsMonthly: [
    { goalName: "Emergency Fund", monthDate: "2025-04-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2025-05-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2025-06-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2025-07-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2025-08-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2025-09-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2025-10-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2025-11-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2025-12-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2026-01-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2026-02-01", balance: "85000" },
    { goalName: "Emergency Fund", monthDate: "2026-03-01", balance: "85000" },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2025-04-01",
      balance: "18000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2025-05-01",
      balance: "18000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2025-06-01",
      balance: "18000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2025-07-01",
      balance: "18000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2025-08-01",
      balance: "18000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2025-09-01",
      balance: "18000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2025-10-01",
      balance: "15000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2025-11-01",
      balance: "15000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2025-12-01",
      balance: "15000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2026-01-01",
      balance: "15000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2026-02-01",
      balance: "15000",
    },
    {
      goalName: "Home Repair Reserve",
      monthDate: "2026-03-01",
      balance: "15000",
    },
  ],

  // ── Contributions (empty — both retired) ─────────────────────────────────
  contributionAccounts: [],

  // ── Portfolio snapshot + per-account balances ────────────────────────────
  portfolioSnapshots: [{ snapshotDate: "2026-03-01" }],

  portfolioAccounts: [
    // James — 401k (not yet rolled over from last employer)
    {
      institution: "Fidelity",
      accountType: "401k",
      taxType: "preTax",
      amount: "1800000",
      label: null,
      ownerPersonName: "James",
      performanceAccountLabel: "James 401k",
    },
    // James — Rollover IRA (from prior employer)
    {
      institution: "Fidelity",
      accountType: "ira",
      taxType: "preTax",
      amount: "1000000",
      label: "Rollover",
      ownerPersonName: "James",
      performanceAccountLabel: "James Rollover IRA",
    },
    // James — Roth IRA
    {
      institution: "Fidelity",
      accountType: "ira",
      taxType: "taxFree",
      amount: "350000",
      label: null,
      ownerPersonName: "James",
      performanceAccountLabel: "James Roth IRA",
    },
    // Patricia — 403b (teacher retirement plan)
    {
      institution: "Vanguard",
      accountType: "403b",
      taxType: "preTax",
      amount: "500000",
      label: null,
      ownerPersonName: "Patricia",
      performanceAccountLabel: "Patricia 403b",
    },
    // Patricia — Rollover IRA
    {
      institution: "Vanguard",
      accountType: "ira",
      taxType: "preTax",
      amount: "200000",
      label: "Rollover",
      ownerPersonName: "Patricia",
      performanceAccountLabel: "Patricia Rollover IRA",
    },
    // Patricia — Roth IRA
    {
      institution: "Vanguard",
      accountType: "ira",
      taxType: "taxFree",
      amount: "150000",
      label: null,
      ownerPersonName: "Patricia",
      performanceAccountLabel: "Patricia Roth IRA",
    },
    // Joint — Taxable brokerage
    {
      institution: "Schwab",
      accountType: "brokerage",
      taxType: "afterTax",
      amount: "1000000",
      label: "Joint Taxable",
      ownerPersonName: "James",
      parentCategory: PERF_CATEGORY_RETIREMENT as "Retirement",
      performanceAccountLabel: "Joint Brokerage",
    },
  ],

  // ── Performance accounts (account metadata for return tracking) ─────────
  performanceAccounts: [
    {
      institution: "Fidelity",
      accountType: "401k",
      accountLabel: "James 401k",
      ownershipType: "individual",
      parentCategory: PERF_CATEGORY_RETIREMENT as "Retirement",
      label: null,
      isActive: true,
      ownerPersonName: "James",
    },
    {
      institution: "Fidelity",
      accountType: "ira",
      accountLabel: "James Rollover IRA",
      ownershipType: "individual",
      parentCategory: PERF_CATEGORY_RETIREMENT as "Retirement",
      label: "Rollover",
      isActive: true,
      ownerPersonName: "James",
    },
    {
      institution: "Fidelity",
      accountType: "ira",
      accountLabel: "James Roth IRA",
      ownershipType: "individual",
      parentCategory: PERF_CATEGORY_RETIREMENT as "Retirement",
      label: null,
      isActive: true,
      ownerPersonName: "James",
    },
    {
      institution: "Vanguard",
      accountType: "403b",
      accountLabel: "Patricia 403b",
      ownershipType: "individual",
      parentCategory: PERF_CATEGORY_RETIREMENT as "Retirement",
      label: null,
      isActive: true,
      ownerPersonName: "Patricia",
    },
    {
      institution: "Vanguard",
      accountType: "ira",
      accountLabel: "Patricia Rollover IRA",
      ownershipType: "individual",
      parentCategory: PERF_CATEGORY_RETIREMENT as "Retirement",
      label: "Rollover",
      isActive: true,
      ownerPersonName: "Patricia",
    },
    {
      institution: "Vanguard",
      accountType: "ira",
      accountLabel: "Patricia Roth IRA",
      ownershipType: "individual",
      parentCategory: PERF_CATEGORY_RETIREMENT as "Retirement",
      label: null,
      isActive: true,
      ownerPersonName: "Patricia",
    },
    {
      institution: "Schwab",
      accountType: "brokerage",
      accountLabel: "Joint Brokerage",
      ownershipType: "joint",
      parentCategory: PERF_CATEGORY_RETIREMENT as "Retirement",
      label: "Joint Taxable",
      isActive: true,
      ownerPersonName: "James",
    },
  ],

  // ── Lifetime money from before the first recorded year ──────────────────
  performanceHistory: [
    {
      category: PERF_CATEGORY_DEFAULT as "401k/IRA",
      year: 2016,
      beginningBalance: "0",
      totalContributions: "0",
      yearlyGainLoss: "0",
      endingBalance: "0",
      annualReturnPct: null,
      employerContributions: "0",
      fees: "0",
      lifetimeGains: "548000",
      lifetimeContributions: "1115000",
      lifetimeMatch: "262000",
    },
  ],

  // ── Retirement settings (household + per-person) ─────────────────────────
  retirementSettings: {
    personName: "James",
    retirementAge: 65,
    endAge: 95,
    returnAfterRetirement: "0.05",
    annualInflation: "0.025",
    salaryAnnualIncrease: "0",
    fiRate: "0.035",
    withdrawalStrategy: "rmd_spending",
    // Pays $2,000 a month from 70, as Patricia's does.
    socialSecurityPia: "1595.74",
    ssStartAge: 70,
  },

  perPersonRetirementSettings: [
    {
      personName: "Patricia",
      retirementAge: 63,
      socialSecurityPia: "1612.90",
      ssStartAge: 70,
    },
  ],

  // ── Mortgages (paid-off home — empty active loans) ──────────────────────
  debts: [],

  mortgageLoans: [
    {
      name: "Primary Residence",
      isActive: false,
      principalAndInterest: "1450",
      interestRate: "0.0425",
      termYears: 30,
      originalLoanAmount: "240000",
      firstPaymentDate: "2000-04-01",
      propertyValuePurchase: "320000",
      propertyValueEstimated: "585000",
    },
  ],

  // Per-account performance history: PERF_HISTORY above.
  accountPerformance: accountPerformanceRows(),

  // ── Other assets + property taxes + home improvements ──────────────────
  otherAssetItems: [
    { name: "Toyota Camry", year: 2024, value: "18000", note: "2021 model" },
    { name: "Toyota Camry", year: 2025, value: "15000", note: "Depreciation" },
    {
      name: "Honda CR-V",
      year: 2024,
      value: "25000",
      note: "2022 model",
    },
    { name: "Honda CR-V", year: 2025, value: "22000", note: "Depreciation" },
  ],

  propertyTaxes: [
    {
      year: 2022,
      assessedValue: "520000",
      taxAmount: "5800",
      note: null,
    },
    {
      year: 2023,
      assessedValue: "545000",
      taxAmount: "6100",
      note: null,
    },
    {
      year: 2024,
      assessedValue: "565000",
      taxAmount: "6350",
      note: null,
    },
    {
      year: 2025,
      assessedValue: "585000",
      taxAmount: "6550",
      note: null,
    },
  ],

  homeImprovements: [
    { year: 2020, description: "Kitchen remodel", cost: "35000" },
    { year: 2022, description: "New roof", cost: "18000" },
    { year: 2024, description: "Bathroom renovation", cost: "12000" },
  ],

  // ── Net-worth annual history ────────────────────────────────────────────
  netWorthAnnual: [
    {
      yearEndDate: "2016-12-31",
      grossIncome: "275000",
      combinedAgi: "230000",
      cash: "45000",
      houseValue: "380000",
      retirementTotal: "2301500",
      portfolioTotal: "2459500",
      mortgageBalance: "155000",
    },
    {
      yearEndDate: "2017-12-31",
      grossIncome: "280000",
      combinedAgi: "235000",
      cash: "50000",
      houseValue: "400000",
      retirementTotal: "2870000",
      portfolioTotal: "3080000",
      mortgageBalance: "142000",
    },
    {
      yearEndDate: "2018-12-31",
      grossIncome: "285000",
      combinedAgi: "240000",
      cash: "55000",
      houseValue: "410000",
      retirementTotal: "2828100",
      portfolioTotal: "3055100",
      mortgageBalance: "128000",
    },
    {
      yearEndDate: "2019-12-31",
      grossIncome: "290000",
      combinedAgi: "245000",
      cash: "60000",
      houseValue: "430000",
      retirementTotal: "3742100",
      portfolioTotal: "4038100",
      mortgageBalance: "113000",
    },
    {
      yearEndDate: "2020-12-31",
      grossIncome: "275000",
      combinedAgi: "240000",
      cash: "65000",
      houseValue: "445000",
      retirementTotal: "4491200",
      portfolioTotal: "4851200",
      mortgageBalance: "97000",
    },
    {
      yearEndDate: "2021-12-31",
      grossIncome: "290000",
      combinedAgi: "250000",
      cash: "70000",
      houseValue: "480000",
      retirementTotal: "5749700",
      portfolioTotal: "6207700",
      mortgageBalance: "80000",
    },
    {
      yearEndDate: "2022-12-31",
      grossIncome: "285000",
      combinedAgi: "245000",
      cash: "80000",
      houseValue: "520000",
      retirementTotal: "4761200",
      portfolioTotal: "5200200",
      mortgageBalance: "62000",
    },
    {
      yearEndDate: "2023-12-31",
      grossIncome: "290000",
      combinedAgi: "248000",
      cash: "85000",
      houseValue: "545000",
      retirementTotal: "6079600",
      portfolioTotal: "6624600",
      mortgageBalance: "42000",
    },
    {
      yearEndDate: "2024-12-31",
      grossIncome: "210000",
      combinedAgi: "195000",
      cash: "90000",
      houseValue: "565000",
      retirementTotal: "6636100",
      portfolioTotal: "7250100",
      mortgageBalance: "0",
    },
    {
      yearEndDate: "2025-12-31",
      grossIncome: "32500",
      combinedAgi: "30000",
      cash: "100000",
      houseValue: "585000",
      retirementTotal: "6379200",
      portfolioTotal: "6989200",
      mortgageBalance: "0",
    },
  ],

  // ── App settings overrides ──────────────────────────────────────────────
  appSettings: [
    { key: SK_BUDGET_ACTIVE_COLUMN, value: 1 },
    { key: SK_EFUND_BUDGET_COLUMN, value: 0 },
    { key: SK_TAX_FILING_STATUS, value: "MFJ" },
  ],
};
