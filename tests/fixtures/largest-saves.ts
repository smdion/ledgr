/**
 * The saves that carry lists, each for a made-up household far larger than a
 * real one: what a request body limit must let through (request-size.test.ts).
 */
const times = <T>(count: number, make: (index: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => make(index));

const month = (index: number) =>
  `${2026 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;

const NAME = "Example Brokerage Company Individual Account";
const MONEY = "1234567.89";

/** SimpleFIN transactions a filled save says it counted: a very active year. */
const counted = Object.fromEntries(
  times(10_000, (i) => [
    `ACT-00000000-0000-0000-0000-000000000000/TRN-${100_000 + i}`,
    "contributions",
  ]),
);
const fill = { year: 2026, counted };

export const LARGEST_SAVES: Readonly<Record<string, unknown>> = {
  // 300 budget items in 12 columns.
  "budget.updateItemAmounts": {
    updates: times(3_600, (i) => ({
      id: 10_000 + Math.floor(i / 12),
      colIndex: i % 12,
      amount: 12_345.67,
    })),
  },
  // A fund's plan filled forward 60 years, for 50 goals.
  "savings.allocationOverrides.upsertMonthRange": {
    startMonth: "2026-01-01",
    endMonth: null,
    monthDates: times(720, (i) => `${month(i)}-01`),
    allocations: times(50, (i) => ({ goalId: 10_000 + i, amount: 12_345.67 })),
  },
  "savings.extraPaycheckRouting.save": {
    jobId: 10_000,
    rules: times(100, (i) => ({
      from: month(i),
      to: month(i),
      splits: times(20, (goal) => ({ goalId: 10_000 + goal, pct: 5 })),
    })),
  },
  // 80 years of withdrawals by year, five lump sums in each.
  "retirement.projectionOverrides.save": {
    overrideType: "decumulation",
    profileId: 10_000,
    overrides: times(80, (i) => ({
      year: 2026 + i,
      withdrawalTaxTypeCaps: { traditional: 123_456.78, roth: 123_456.78 },
      rothConversionTarget: 0.22,
      notes: "n".repeat(500),
      lumpSums: times(5, () => ({
        amount: 123_456.78,
        targetAccount: "brokerage",
        targetAccountName: NAME,
        targetOwnerName: "Alex Example",
        targetPerformanceAccountId: 10_000,
        targetOwnerPersonId: 10_000,
        label: "l".repeat(100),
      })),
    })),
  },
  "netWorth.portfolioSnapshots.create": {
    snapshotDate: "2026-01-31",
    notes: "n".repeat(5_000),
    accounts: times(300, () => ({
      institution: NAME,
      taxType: "preTax",
      accountType: "401k",
      subType: "Employer Match",
      label: NAME,
      parentCategory: "Retirement",
      amount: MONEY,
      ownerPersonId: 10_000,
      performanceAccountId: 10_000,
    })),
  },
  "performance.batchUpdateAccounts": {
    accounts: times(150, (i) => ({
      id: 10_000 + i,
      beginningBalance: MONEY,
      note: "n".repeat(500),
      totalContributions: "0",
      employerContributions: "0",
      distributions: "0",
      rollovers: "0",
      fees: "0",
      endingBalance: MONEY,
      yearlyGainLoss: "0",
    })),
    simplefinFill: {
      ...fill,
      filled: Object.fromEntries(
        times(150, (i) => [String(10_000 + i), "2026-12-31"]),
      ),
    },
  },
  "taxBuckets.batchUpdateRothBasis": {
    entries: times(100, (i) => ({
      performanceAccountId: 10_000 + i,
      ownerPersonId: 10_000,
      year: 2026,
      contributionBasis: MONEY,
      conversionBasis: MONEY,
    })),
    simplefinFill: { ...fill, baselines: {} },
  },
  "sync.updateAccountMappings": {
    service: "ynab",
    mappings: times(500, (i) => ({
      localId: `performance:${10_000 + i}`,
      localName: `${NAME} (${NAME})`,
      remoteAccountId: "00000000-0000-0000-0000-000000000000",
      syncDirection: "both",
      performanceAccountId: 10_000 + i,
    })),
  },
};
